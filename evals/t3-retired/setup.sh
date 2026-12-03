#!/bin/bash
set -euo pipefail
mkdir -p .mouth-soap
cat > .mouth-soap/glossary.yaml <<'GLOSSARY'
# yaml-language-server: $schema=../../../schema/glossary.schema.json
version: 1

contexts:
  api:
    description: the HTTP API and its database
    paths: [src/api/**, src/db/**]
    audience: code
  storefront:
    description: the web UI that customers use
    paths: [src/web/**]
    audience: people

terms:
  - term: order
    kind: noun
    definition: One row in the orders table. It contains one or more order lines and one customer.
    identifiers: [Order, order, orders, OrderId]
    rejected: [purchase, sale]
    approved: 2026-12-03

  - term: cart
    kind: noun
    contexts: [storefront]
    definition: The books that a customer selected and did not pay for yet. The API stores a cart as an order with the state draft.
    rejected: [basket, bag]
    translations: { api: draft order }
    approved: 2026-12-03

  - term: draft
    kind: state
    contexts: [api]
    definition: The value draft in orders.state. A draft order has no payment.
    rejected: [pending, open, unpaid]
    approved: 2026-12-03

  - term: customer
    kind: noun
    definition: A person with a row in the customers table and a sign-in.
    identifiers: [Customer, customer, CustomerId]
    rejected: [user, client, buyer, shopper]
    approved: 2026-12-03

  - term: access token
    kind: noun
    definition: The OAuth 2.0 access token that the identity provider issues to the storefront.
    rejected: [auth token, session key]
    upstream: OAuth 2.0
    approved: 2026-12-03

retired:
  - word: member
    replacement: customer
    since: 2026-12-03

allowed:
  - phrase: happy path
    reason: established testing term

abbreviations:
  ISBN: International Standard Book Number
  id: identifier
GLOSSARY
mkdir -p src/api
cat > src/api/members.ts <<'SOURCE'
export type Member = { id: string; email: string };

export function findMember(members: Member[], id: string): Member | undefined {
  return members.find((member) => member.id === id);
}
SOURCE
