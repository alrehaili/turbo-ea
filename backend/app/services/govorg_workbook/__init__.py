"""The GovOrg Excel workbook: export, preview and import (WP2.4).

* ``layout`` — which sheets and columns there are, read from the live
  metamodel, and how a stored value becomes a cell and back.
* ``landscape`` — the cards and relationships one reader sees, and how a card
  is written in a cell.
* ``exporter`` — writes the workbook.
* ``importer`` — compares a workbook with the inventory and applies it.

The rules that keep a workbook from doing harm: an empty cell changes nothing,
a missing row deletes nothing, a card or relationship that is already there is
never created again, a row changed since the export is refused, and a workbook
with any error is not applied at all. Every write goes through
``card_write_service`` and ``apply_relation_operations``, so the relationship
rules hold here as everywhere else.
"""
