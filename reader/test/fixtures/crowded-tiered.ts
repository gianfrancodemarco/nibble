// A 12-node tiered map — the protocol budget — with edges that skip a
// column (cdn → blob), run down a column (api → rate), form a twin pair
// (auth ↔ flags) and carry labels. Same document as crowded-tiered.json,
// which `nibble lint` accepts; the .ts copy exists because the test build
// is one concatenated script with no module loader.
const crowdedTieredFixture: MapVisual = {
  "kind": "map",
  "title": "twelve nodes, crossing edges",
  "nodes": [
    {
      "id": "cdn",
      "label": "cdn",
      "tier": "edge"
    },
    {
      "id": "lb",
      "label": "load balancer",
      "tier": "edge"
    },
    {
      "id": "api",
      "label": "checkout-api",
      "tier": "service",
      "focus": true
    },
    {
      "id": "auth",
      "label": "auth",
      "tier": "service",
      "group": "platform"
    },
    {
      "id": "rate",
      "label": "rate limiter",
      "tier": "service"
    },
    {
      "id": "flags",
      "label": "feature flags",
      "tier": "service",
      "group": "platform"
    },
    {
      "id": "worker",
      "label": "worker"
    },
    {
      "id": "cache",
      "label": "price cache",
      "tier": "data"
    },
    {
      "id": "db",
      "label": "postgres",
      "tier": "data"
    },
    {
      "id": "queue",
      "label": "queue",
      "tier": "data"
    },
    {
      "id": "blob",
      "label": "blob store",
      "tier": "data"
    },
    {
      "id": "metrics",
      "label": "metrics",
      "tier": "data"
    }
  ],
  "edges": [
    {
      "from": "cdn",
      "to": "lb"
    },
    {
      "from": "lb",
      "to": "api",
      "label": "https"
    },
    {
      "from": "lb",
      "to": "worker",
      "label": "internal"
    },
    {
      "from": "api",
      "to": "cache",
      "style": "miss",
      "label": "lookup"
    },
    {
      "from": "cache",
      "to": "db",
      "label": "on miss"
    },
    {
      "from": "api",
      "to": "queue",
      "style": "weak"
    },
    {
      "from": "api",
      "to": "auth",
      "label": "verify"
    },
    {
      "from": "auth",
      "to": "flags"
    },
    {
      "from": "cdn",
      "to": "blob",
      "label": "origin"
    },
    {
      "from": "worker",
      "to": "metrics",
      "label": "emit"
    },
    {
      "from": "rate",
      "to": "db",
      "label": "counters"
    },
    {
      "from": "api",
      "to": "rate"
    },
    {
      "from": "flags",
      "to": "db"
    },
    {
      "from": "flags",
      "to": "auth",
      "label": "reads"
    }
  ]
} as MapVisual;
