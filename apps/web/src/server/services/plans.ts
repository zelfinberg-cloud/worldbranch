export const PLANS = [
  { id: "community", name: "Community", price: 0, blurb: "The open-source runtime, CLI, GitHub Action and this self-hosted dashboard.", features: ["Unlimited local runs", "SQLite, file and HTTP adapters", "Policies + signed receipts", "Apache-2.0"] },
  { id: "pro", name: "Pro", price: 49, blurb: "Hosted review inbox for one product team.", features: ["3 reviewer seats", "2,000 runs / month", "12-month receipt archive", "Email support"] },
  { id: "team", name: "Team", price: 149, blurb: "For teams shipping agents that touch customer data.", features: ["15 reviewer seats", "20,000 runs / month", "Policy packs per project", "SSO-ready audit export"] },
  { id: "scale", name: "Scale", price: 399, blurb: "For platforms running agents across many tenants.", features: ["Unlimited seats", "100,000 runs / month", "36-month archive", "Priority adapter requests"] }
] as const;
