"""What a free-text card search matches, and how it ranks — one definition.

Six endpoints back a card search box: the inventory and global search
(``GET /cards``), a published portal's own filter, a saved view's OData feed,
the two TurboLens Architect pickers, and the extension data bridge. Each had
its own copy of ``or_(name, description)``, which is how ``alias`` — a real,
importable, exportable card column — ended up matched by none of them: a user
could import an alias, see it in the Excel export, and never find the card
again (#1108).

An alias **is** a name: the internal one a company calls the thing by
("CRM-v2", "ERP-Legacy"). So it joins ``name`` in the relevance ranking, while
``description`` stays filter-only — a term buried in a paragraph says nothing
about how good a match the row is.

A published portal is the one search box that does not match all three texts:
its visitors have no account, and what a search finds tells them what the
searched text holds, so it reads only what its page shows. It never shows the
alias or a translation, and shows the description unless the admin hid it
(``portal_card_filters.public_search``).
"""

from __future__ import annotations

from sqlalchemy import func, or_
from sqlalchemy.sql.elements import ColumnElement

from app.models.card import Card
from app.services.search_rank import search_filter, search_rank

__all__ = ["card_search_filter", "card_search_rank"]

# Translated content (``cards.translations``) is searched too, so a card is
# found by its Arabic name whatever the UI language (services/card_translations).
_AR = Card.translations["ar"]
_AR_NAME = _AR["name"].astext
_AR_DESCRIPTION = _AR["description"].astext
_AR_ALIAS = _AR["alias"].astext


def card_search_filter(
    search: str, *, description: bool = True, alias: bool = True, translations: bool = True
) -> ColumnElement[bool]:
    """The texts a card search box matches: name, description and alias, in each locale.

    ``description`` / ``alias`` switch that text off in every locale, and
    ``translations`` the translated texts; the plain name always matches.
    """
    clauses = [search_filter(Card.name, search)]
    if description:
        clauses.append(search_filter(Card.description, search))
    if alias:
        clauses.append(search_filter(Card.alias, search))
    if translations:
        clauses.append(search_filter(_AR_NAME, search))
        if description:
            clauses.append(search_filter(_AR_DESCRIPTION, search))
        if alias:
            clauses.append(search_filter(_AR_ALIAS, search))
    return or_(*clauses)


def card_search_rank(
    search: str, *, alias: bool = True, translations: bool = True
) -> ColumnElement[int]:
    """Relevance over the two *name-like* columns — whichever ranks better.

    ``search_rank`` is NULL-safe (a NULL column falls through to its no-match
    tier), so a card carrying no alias ranks exactly where it did before this
    existed. ``alias=False`` and ``translations=False`` leave those names out.
    """
    ranks = [search_rank(Card.name, search)]
    if alias:
        ranks.append(search_rank(Card.alias, search))
    if translations:
        ranks.append(search_rank(_AR_NAME, search))
        if alias:
            ranks.append(search_rank(_AR_ALIAS, search))
    return func.least(*ranks) if len(ranks) > 1 else ranks[0]
