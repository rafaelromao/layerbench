# A variant is a document of its own, that names its base

A variant is a whole layout its owner keeps beside another one. It is stored as a document of a
collection of its own, `variants`, holding `{ base, layout }`, where `base` is the reference a link
names the base by (`qwerty`, `community:<id>` or `custom:<id>`). A list of variants inside the base's
document was the other way: that document is what a link carries, Export prints and Submit and Propose
change send, so each of them would have had to take the variants out, and a bundled or community base
has no document of the user's to hold them. With the reference on the variant's side, nothing sent of a
base can say it has variants, and no code has to see to it. So a variant is the one layout a user keeps
that is no custom document (ADR 0003): it is listed with its base alone, and links name it otherwise.

**The id.** Its document id is random and never changes, so a rename moves nothing and two browsers
never give two variants the same one. A link names it `variant:<id>`, and its layout, stored or
carried whole in a link, has that same `variant:<id>` as its id. A layout carried whole opens as the
custom layout saved under the id it carries, and Save then saves over that one; a document id is a word
with no colon in it (`isDocumentId`), so a variant's can never be taken for one, by this version or by
one that knows no variants, where the link opens as a layout of its own. The layout session and the
drafts hold that id in `storedId` as they hold a custom layout's, and `storedRef` names either in a link.

**What a base's change does.** A custom layout's id follows its name, so renaming one writes its
variants again with the new reference (`moveVariants`), before its old copy goes; so does settling a
merged proposal. A community layout bundled needs no write: a reference to one the community has no more
is read as the bundled one of the same id (`baseNow`). An id that variants name as their base is not
given to another layout (`reservedIds`), or a new layout would take up the variants of one long gone.

**The version.** A save is weighed against the version of the document its editor read. Moving a
variant writes its document and is no edit of it, so what an editor remembers of one is the version of
its document with that of its layout alone beside it (`variantVersion`): a save whose layout is still
the one stored goes over it, whatever its base is by then, and writes the base stored. Between two
browsers the sync does the same: where one only moved a variant and the other edited it, both changes
are kept and nothing is asked (`withMove`).

**The choice.** Which variant the Library ranks in its base's place is kept in this browser, by the
variant's id and not by the base, so it follows the variant through all of the above with nothing to
move. Of two chosen for one base, which a move, or a community layout bundled, can make, the latest
stands.
