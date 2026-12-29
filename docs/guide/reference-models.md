# Reference Models

**Reference Models** holds your agency's reference models, one per NORA domain: business (BRM), beneficiary experience (BXRM), applications (ARM), data (DRM), technology (TRM) and security (SRM). Each model is a tree of coded items. A card is classified against a model by the domain's code field on the card, or by an explicit mapping.

The name of a model, the names of its items and the texts of its poster are entered once, in any language, and read the same in every screen language. The Excel file has the columns **Code**, **Parent Code**, **Name**, **Description** and **Sort Order**. A file with the former column *Name (Arabic)* is refused: put the text in **Name** and delete that column.

## Which cards a model counts

Coverage counts the cards of every card type the domain classifies:

| Domain | Card types | Code field |
|---|---|---|
| Business | Business Capability | BRM Code |
| Beneficiary experience | Government Service | BXRM Code |
| Applications | Application | ARM Code |
| Data | Data Object | DRM Code |
| Technology | IT Component, and the NORA building blocks Server, Physical Host, Network Device, Storage, Containerization Engine, Infrastructure Service, Infrastructure Management Tool, Peripheral Device and License | TRM Code |
| Security | Security Control, and the NORA building blocks Security Hardware, Security Software and Security Service | SRM Code |

A card counts whichever NORA profile is active, so native technology and security cards count under the exact NORA metamodel even though IT Component is hidden there. Data centers and network circuits are not classified by the TRM: they house or connect technology components rather than being one.

Each card is counted once. A legacy IT Component and a native Server that describe the same asset are two cards and both count until one is archived; the reference model does not guess that two cards are the same asset.

## Reading coverage

For a published model, every counted card is one of:

- **Mapped** — its code matches an item of the model, or it has an explicit mapping.
- **Unmatched** — it has a code, but no item of the model carries that code.
- **Uncoded** — it has no code yet.

Cards you may not read are never counted.

The **Reference Models** report counts these mappings too. Where a card type has no classification field and no model is published, the report and the evidence workbook say *not available* instead of 0%. Data sensitivity is shown beside the official data classification and never counted as one.

## Mapping from a card

A card shows the elements it is mapped to, and with the right permission you can map it there. See [Card details](card-details.md#reference-models).

## Illustrative samples

The kit-preview starters (for example *National Business RM (kit preview)*) are sample content from the DGA awareness kit, not the published national models. They are marked **Illustrative sample**, even after an agency publishes one unchanged, so coverage against them is never read as conformance. A new installation does not contain them; installations made before 2.84.1 may.
