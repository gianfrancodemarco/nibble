package cmd

import (
	"net/http/httptest"
	"testing"
)

func TestAPIPlateAnswerCards(t *testing.T) {
	_, ctx, plate, visual := sealedWithReview(t, 4)
	api, err := newAPIServer(plate)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(api.handler())
	t.Cleanup(ts.Close) // after the event stream's body closes (cleanups run last-first)

	type plateAnswers struct {
		Total   int  `json:"total"`
		Answers *int `json:"answers"`
		Nibbles []struct {
			N       int    `json:"n"`
			Answers string `json:"answers"`
			Refs    []struct {
				Trust apiTrust `json:"trust"`
			} `json:"refs"`
		} `json:"nibbles"`
	}
	var p plateAnswers
	getJSON(t, ts.URL+"/api/plate", &p)
	if p.Answers == nil || *p.Answers != 0 || p.Total != 4 {
		t.Fatalf("before: answers %v total %d, want 0 and 4", p.Answers, p.Total)
	}
	for _, n := range p.Nibbles {
		if n.Answers != "" {
			t.Fatalf("walkthrough nibble %d carries answers %q", n.N, n.Answers)
		}
	}

	// an answer card lands while a client is connected
	ch := sseEvents(t, ts.URL)
	if code, _, errb := run(t, ctx, "add", plate, "--title", "the retry path", "--visual", visual,
		"--answers", "2.1", "--ref", "src/prices.ts:3-4 @cache the ttl"); code != 0 {
		t.Fatal(errb)
	}
	waitEvent(t, ch, `nibble {"n":5}`)

	p = plateAnswers{}
	getJSON(t, ts.URL+"/api/plate", &p)
	if p.Total != 4 || p.Answers == nil || *p.Answers != 1 || len(p.Nibbles) != 5 {
		t.Fatalf("after: total %d, answers %v, %d nibbles; want 4, 1, 5", p.Total, p.Answers, len(p.Nibbles))
	}
	card := p.Nibbles[4]
	if card.N != 5 || card.Answers != "2.1" {
		t.Fatalf("fifth nibble = n%d answers %q, want n5 answers 2.1", card.N, card.Answers)
	}
	if len(card.Refs) != 1 || card.Refs[0].Trust.Level != "exact" {
		t.Fatalf("answer card refs = %+v, want one exact ref", card.Refs)
	}
}
