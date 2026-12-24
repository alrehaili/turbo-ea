# WP-B2 + WP-C evidence (Gate 1, 2026-12-16)

> Some pictures named here are not kept in the repository.

Isolated environment only (GA-6): PostgreSQL on `localhost:5433`, database `turboea_cdm` (NORA profile), backend on the
WP-B2/C code (commit `b24e895c3`). On start-up the app upgraded the database `1193 -> 1194` itself.

## Service and HR, built through the live HTTP API

Script: picks the cards, calls `POST /data-models/{id}/inventory-discovery`, applies what `discoveryOps` would build
(concepts + traces, context cards, concept-to-concept relations), adds the Service groups and the three hand-drawn
relationships, publishes, reads revision 1 and exports. Its output, unedited:

```text
ROLES (NORA, effective): {
 "concept_types": [
  "DataObject"
 ],
 "domain_types": [],
 "context_types": [
  "BusinessCapability",
  "BusinessProcess",
  "GovService",
  "OrganizationalUnit",
  "Application"
 ],
 "eligible_relation_types": [
  "relDataObjectToCapability",
  "relProcessToDataObj",
  "relAppToDataObj",
  "relNora2DataObjectApplication",
  "relNora2DataObjectOrganizationalUnit",
  "relGovServiceToDO",
  "relProcessToBC",
  "relProcessToApp",
  "relAppToBC",
  "relGovServiceToProcess"
 ],
 "configured": false
}

===== Service Sustainability
discovery status 200
  card  Supplier                     DataObject           role=concept
  card  Contract                     DataObject           role=concept
  card  Product                      DataObject           role=concept
  card  Delivery                     DataObject           role=concept
  card  Supplier Management          BusinessProcess      role=context
  card  Service Sustainability          BusinessCapability   role=context
  rel   Contract                     --relDataObjectToCapability--> Service Sustainability          kind=concept-context
  rel   Supplier Management          --relProcessToBC--> Service Sustainability          kind=context-context
  rel   Supplier Management          --relProcessToDataObj--> Supplier                     kind=concept-context
  truncated False
  applied revision 1 ops 19
  content: entities ['Delivery', 'Product', 'Supplier', 'Contract'] | context ['Service Sustainability', 'Supplier Management'] | groups [('Goods', None), ('Supply', None)]
   relationship is party to | known False | How many Contract relate to each Supplier, and the reverse, is not stated.
   relationship governs | known False | How many Delivery relate to each Contract, and the reverse, is not stated.
   relationship covers | known False | How many Product relate to each Contract, and the reverse, is not stated.
  publish 201
  revision schema_version 3 captured labels ['Contract', 'Delivery', 'Service Sustainability', 'Product', 'Supplier', 'Supplier Management']
  export 200 keys ['format', 'format_version', 'model', 'revisions', 'semantic', 'semantic_hash', 'views']

===== Human Resources
discovery status 200
  card  Employee                     DataObject           role=concept
  card  Employee Onboarding          BusinessProcess      role=context
  card  Human Resources Management   BusinessCapability   role=context
  card  Human Resources Department   OrganizationalUnit   role=context
  card  Workforce Records System     Application          role=context
  card  Hire an Employee             GovService           role=context
  rel   Workforce Records System     --relAppToDataObj--> Employee                     kind=concept-context
  rel   Hire an Employee             --relGovServiceToDO--> Employee                     kind=concept-context
  rel   Employee                     --relNora2DataObjectApplication--> Workforce Records System     kind=concept-context
  rel   Employee                     --relNora2DataObjectOrganizationalUnit--> Human Resources Department   kind=concept-context
  rel   Employee Onboarding          --relProcessToApp--> Workforce Records System     kind=context-context
  rel   Employee Onboarding          --relProcessToBC--> Human Resources Management   kind=context-context
  rel   Employee Onboarding          --relProcessToDataObj--> Employee                     kind=concept-context
  truncated False
  applied revision 1 ops 7
  content: entities ['Employee'] | context ['Hire an Employee', 'Human Resources Management', 'Workforce Records System', 'Employee Onboarding', 'Human Resources Department'] | groups []
  publish 201
  revision schema_version 3 captured labels ['Employee', 'Employee Onboarding', 'Hire an Employee', 'Human Resources Department', 'Human Resources Management', 'Workforce Records System']
  export 200 keys ['format', 'format_version', 'model', 'revisions', 'semantic', 'semantic_hash', 'views']
```

Reading it:

- **Service:** 3 inventory relations found. `Supplier -> Supply Chain` and `Contract -> Supply Chain` are absent because
  DataDomain is hidden under NORA, so it holds no role (as at Gate A). No relation joins two Service concepts in the
  inventory, so the three Service relationships are drawn by hand, with cardinality not stated.
- **HR:** 7 inventory relations found, matching WP-A's 7/7. Both relation types between Workforce Records System and
  Employee are kept as two rows, each in its own direction.
- Every Service and HR inventory relation reaches a context card. The approved schema stores a relationship between two
  entities only, so none of them is stored; how they are drawn is the open Gate 1 question.

## Screenshots

- `g1-logical-model.png`: logical designer on the new backend (4 entities, keys, FK columns, relationships), unchanged.
- `g1-explore-catalog.png`: Explore Catalog, "no catalog connected" state, unchanged; no page errors.
- `g1-models-list.png`: the models list with the Gate 1 conceptual models.
- `g1-service-conceptual-interim.png`: the Service model in the current (ERD) body. It renders; groups and context cards are
  not drawn and unstated cardinality shows as 0..*, until WP-B3 replaces the body. The entities were placed in the view
  by a `PATCH` of the view (the API script did not place them; the UI's own import does).
- No physical model exists in the isolated database, so the physical designer was not exercised in the browser. It is
  covered only by `test_data_model_physical.py` and the reverse-engineering suites, which passed.
