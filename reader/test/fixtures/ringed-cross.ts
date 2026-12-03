// A 12-node ringed map whose edges cross rings — rest → dependent →
// changed — so straight edges would run through the changed band. Same
// document as ringed-cross.json, which `nibble lint` accepts.
const ringedCrossFixture: MapVisual = {
  "kind": "map",
  "title": "blast radius, edges across rings",
  "nodes": [
    {
      "id": "pricing",
      "label": "pricing.go",
      "ring": "changed",
      "focus": true
    },
    {
      "id": "pricing-rules",
      "label": "pricing_rules.go",
      "ring": "changed"
    },
    {
      "id": "money",
      "label": "money.go",
      "ring": "changed"
    },
    {
      "id": "api",
      "label": "checkout_api.go",
      "ring": "dependent",
      "group": "callers"
    },
    {
      "id": "cart",
      "label": "cart_service.go",
      "ring": "dependent",
      "group": "callers"
    },
    {
      "id": "tests",
      "label": "pricing_test.go",
      "ring": "dependent",
      "group": "tests"
    },
    {
      "id": "fixtures",
      "label": "fixtures/prices.json",
      "ring": "dependent",
      "group": "tests"
    },
    {
      "id": "config",
      "label": "config/rates.yaml",
      "ring": "dependent",
      "group": "config"
    },
    {
      "id": "auth",
      "label": "auth.go",
      "ring": "rest"
    },
    {
      "id": "db",
      "label": "db.go",
      "ring": "rest"
    },
    {
      "id": "metrics",
      "label": "metrics.go",
      "ring": "rest"
    },
    {
      "id": "main",
      "label": "main.go",
      "ring": "rest"
    }
  ],
  "edges": [
    {
      "from": "api",
      "to": "pricing",
      "label": "calls"
    },
    {
      "from": "cart",
      "to": "pricing",
      "label": "calls"
    },
    {
      "from": "tests",
      "to": "pricing-rules"
    },
    {
      "from": "fixtures",
      "to": "tests"
    },
    {
      "from": "config",
      "to": "pricing-rules",
      "label": "loads"
    },
    {
      "from": "pricing",
      "to": "money"
    },
    {
      "from": "main",
      "to": "api"
    },
    {
      "from": "api",
      "to": "db",
      "style": "weak"
    },
    {
      "from": "metrics",
      "to": "api",
      "style": "weak"
    }
  ]
} as MapVisual;
