# @ltr8/internet — the text forms of network identifiers

A TypeScript library for the text forms of network identifiers, each to its RFC: URI and IRI
references, IPv4 and IPv6 addresses, CIDR networks, EUI-48 and EUI-64 addresses, host names
(IDNA2008), hosts, hosts with a port, mailboxes and URI Templates. Its runtime dependencies are of
the ltr8 family alone: it may depend on another ltr8 library, and on nothing outside the family. It
has two: `@ltr8/unicode-identifier`, for Normalization Form C, the joining type and virama class,
and the runtime's Unicode version; and `@ltr8/unicode-units`, which counts a text in code points
and UTF-8 bytes and steps over its code points.
`scripts/smoke.sh` checks that the archive installs those and nothing else.

`README.md` is the account a consumer reads.

This repository is the TypeScript port of the ltr8-internet project, one library in several
languages, managed from its hub, `../ltr8-internet`
([ltr8-io/ltr8-internet](https://github.com/ltr8-io/ltr8-internet)). The hub holds what every port
shares:

- the issues, for every port: this repository takes none and keeps no list of outstanding work;
- `conformance/` — the suite that says the ports agree;
- `docs/surface.md` — each question's name in each language;
- `docs/differences.md` — the differences that are deliberate;
- `docs/releasing.md` — the rules every release keeps.

Five rules are the project's:

- **No port is the reference.** Where two ports differ is settled by the text form's RFC, and
  never by what another port answers.
- **The value's type is the host's, where it has one.** Each value the library reads is answered
  with the platform's own type for it, preferably an immutable one, and no new type is defined
  beside it: the library parses strictly itself, answers with the platform's type, and adds what
  the type lacks as functions over it. Where the platform has no such type, or its type cannot hold
  the standard's value exactly, the library defines its own. The ports agree in their answers, not
  in their types.
- **A format refuses with a typed syntax exception** that carries a stable reason code and an
  index, and nothing returns null. The reason and the index are the contract between ports; the
  message is this port's own. A check that answers a boolean, with no exception, stands beside each
  read and each write.
- **A change starts from an issue at the hub**, which a commit and a pull request name as
  `Refs ltr8-io/ltr8-internet#N` and never close: an issue that names ports is closed at the hub,
  when its fix is released in every port it names. No issue is opened here, and no pull request
  is taken from outside the project (`CONTRIBUTING.md`): a change is made in every port at once.
- **The ports agree on `MAJOR.MINOR`, and the patch is this port's own.** Every port at one
  `MAJOR.MINOR` has the same surface and gives the same answers, but for the differences
  `docs/differences.md` lists. A minor or major version changes what a caller sees, and is released
  in every port together, on the owner's word; a port with nothing to change still releases the
  number. A patch is this port's alone: a fix to a defect against the suite, to the cost or to the
  build, or what npm alone needs for the packaging, that breaks no dependent. It changes no surface
  and no answer the suite asks for, and moves no other port's number. A prerelease is this port's
  own, `1.0.2-rc.0`, and claims no alignment.

The library was written in the TSON implementation for TypeScript,
`litterat/ltr8-io-tson-typescript`, and imported here with its tests; the commit that brought it
names its source in an `Imported-from:` trailer.

## Build

**This list is the CI job, in order** (`.github/workflows/ci.yml`).

```bash
./scripts/fetch-references.sh    # the hub's suite, at its pinned commit
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run check:unicode    # the two Unicode tables against their generator
npm test
npm run build            # tsup, ESM + CJS + dts
npm run check:package    # publint + are-the-types-wrong
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

CI runs the job on Node 24.3.0, which has Unicode 16.0, on the newest Node 24, the oldest line
`package.json` admits, and on the newest released line. The last two have the version their release
brings, 17.0 or later. No Node of CI has 15.0 or 15.1.

**A new Unicode version** takes a release of `@ltr8/unicode-identifier` that carries it, its
`@unicode/unicode-*` package pinned in `package.json`, its `DerivedCombiningClass.txt` in
`test/data/` in place of the last, `npm run gen:unicode`, the tests run on a Node that has it, and
the README's list of marks a version changed. Until then a runtime of it is judged by its own data,
and the tests that compare with the data skip there, which `npm run check:unicode` warns of.

`test/hub/` asks the library every case of the hub's conformance suite but those of octets, which it
skips, through every entry point it gives the case's format. `test/hub/suite.ts` reads a suite of
version 3 of the case format to the contract in its `README.md`, and judges each case through an
adapter; it, `suite.test.ts` and `engine.test.ts` are the same files in every TypeScript port, made
in ltr8-datetime-typescript and copied unchanged, the copies parting until every port has moved to
version 3. `test/hub/internet.ts` is this library's adapter: what the hub's README lists of each of
the seventeen formats, how each is made from a case's options, with the library's refusals and the
reader's, and what each read and write answers as a case states it. It finds the hub where
`LTR8_HUB_INTERNET` names a checkout, or in the directory `LTR8_HUBS` names, or in
`.references/hubs/`, or beside this repository. **A hub that is not found reads green**: its cases
skip unless `LTR8_REQUIRE_HUB_VECTORS` is set, as CI and the release set it. The commit is pinned in
`scripts/fetch-references.sh`, which writes it to a file `PIN` beside the cases it fetches, and in
the adapter's `PIN`; the reader refuses a checkout at another commit. Moving it is a change like
any other.

Packing builds first (`prepack`), so an archive made by `npm pack` or any publish holds the source
at hand, never a `dist/` left from an earlier build.

## A change

All work goes through a pull request: a branch off `main`, a pull request against `main`, and
nothing committed to `main` directly. A commit to a branch waits for nothing.

A pull request of code is assessed by an agent that did not write it, one given this repository
and the pull request and nothing else, and its assessment is a comment on the pull request. Code
is everything but prose: sources, tests, the build, the workflows and the scripts. A pull request
of documentation alone, the Markdown files, needs no assessment. The hub's manager merges, as a
merge commit, when the assessment is clean and CI is green for the head commit. A finding goes
back to the writer, and the pull request is assessed again.

Whoever writes a change does not assess it and does not merge it.

### Before a pull request

Run these and report the results; fix what fails.

1. **The CI job, every step and in its order** (Build): `npm ci` and never a fresh resolve,
   typecheck, lint, format, the tests, the build, `check:package`, the smoke test. Count the tests
   that ran from the test run's summary, and say which Node ran them: CI runs the Nodes this
   machine lacks.
2. **A fix's test fails without the fix.** Undo the source change in the working tree, rerun the
   new test, watch it fail, restore. Say in the report that you did. A test that passes either
   way guards nothing.
3. **Comments in every edited file say why, never what**: the ones the edit made untrue or
   unnecessary are deleted, and none was added to describe the change (Conventions).
4. **`README.md` says what the library now does.** A change a caller can see changes the README
   in the same pull request.
5. **This file's invariants are updated only if an invariant changed**, and each still names the
   test that holds it.
6. **A change to the surface is a change for its consumers.** `test/surface.test.ts` and
   `scripts/smoke.sh` list the exports exactly, and the hub's `docs/surface.md` names each. Until
   a version is published the names are free to change.
7. **Check the hub's open issues**, which are the outstanding work
   (`gh issue list -R ltr8-io/ltr8-internet`). Ask of each "does this branch settle it, or make it
   false?", not only the issue the work started from, and name each one that it does in the
   report, for the manager. Closing an issue is the hub's.

### The pull request

1. The issue at the hub that the work starts from (`gh issue view <n> -R ltr8-io/ltr8-internet`):
   the defect or the goal, with the reproduction, and the durable record of _why_. It exists
   before the work does. No issue is opened in this repository; where the work has none at the
   hub, say so and wait for it.
2. One commit, or the cadence the manager set; the message ends `Refs ltr8-io/ltr8-internet#N`,
   then the co-author line. Never a closing keyword (`Closes`, `Fixes`, `Resolves`) against a hub
   issue, in the commit or in the pull request: it would close the issue at the merge, and an
   issue that names ports is closed when its fix is released in every port it names.
3. `git push -u origin <branch>`, then `gh pr create --base main`.
4. CI, matched to the head commit: `gh pr checks --watch` can return at once with the _previous_
   commit's finished run.

   ```
   SHA=$(git rev-parse HEAD)
   gh run list --commit "$SHA" --json databaseId,status,conclusion
   gh run watch <id> --exit-status        # never piped: a pipe reports the last command's status
   ```

   Report the pull request's link and the conclusion for that SHA, with each Node of the matrix.
   Then stop: the assessment and the merge are not the writer's.

A tag is no part of a change: pushing `v<version>` starts a release.

## Releasing

A release waits for the owner's word for that version, and it is the one thing here that does. It
goes to npm, and once published a version is permanent. No npm token is stored anywhere.
`.github/workflows/release.yml` stages a version and nothing more, and staging publishes nothing.

A minor or major version is the project's: every port releases it together, each by its own steps,
under the rules of the hub's `docs/releasing.md`. A patch is this port's own, and is released here
alone.

1. A pull request sets the version to the release, in `package.json` and `package-lock.json`
   alike (`npm version <version> --no-git-tag-version`), and its merge commit on `main` is tagged
   `v<version>`.
2. Pushing the tag runs the release workflow. It refuses a tag that is not `v` and the version
   `package.json` states, or whose commit is not on `main`, and an npm that cannot stage, runs the
   steps of the CI job, and ends with `npm stage publish --provenance`, under the tag `latest`, or
   `next` for a prerelease. npm holds the version and shows it to nobody.
3. The owner looks at what is held (`npm stage list @ltr8/internet`,
   `npm stage download <stage-id>`) and publishes it with `npm stage approve <stage-id>`, or on
   npmjs.com; either asks for the owner's second factor. Nothing else publishes it.

The `npm stage` commands need npm 11.15.0 or later, the version they are new in. The workflow
stages with the npm its Node brings and installs none, so it states the same number (`needed`, in
the step that refuses) and stops before it builds anything where that npm is older.

The workflow is the package's trusted publisher only once the owner makes it so, and a package
that does not exist yet has none: the first version is staged by the owner, signed in. After it,
`npm trust github @ltr8/internet --file release.yml --repo ltr8-io/ltr8-internet-typescript
--allow-stage-publish` makes the workflow the trusted publisher. A workflow with no trusted
publisher fails its last step with E401.

## Conventions

- No runtime dependency outside the ltr8 family. There are two, `@ltr8/unicode-identifier` and
  `@ltr8/unicode-units`, and `scripts/smoke.sh` checks that the packed archive installs them and
  nothing else.
- Node 24 or later and current browsers: no Node built-in and no DOM API in `src/`, which
  `tsconfig.json`'s empty `types` enforces.
- Functions over plain data.
- **A comment says why, never what.** Present tense, current contract: no dates, no "used to", no
  "no longer". An edit deletes the comments it makes untrue.
- `src/index.ts` is the whole surface, an explicit list. Its comment, and that of each exported
  declaration, says what: what a caller may pass and what comes back.
- A behaviour is pinned by a test that asserts results exactly, and a fix's test is shown to fail
  without the fix.
- No literal control, BOM, NEL, LS or PS character and no lone surrogate in source or tests:
  `\uXXXX` escapes.
- `noUncheckedIndexedAccess` is on and non-null assertions are not used: an indexed read is
  written `?? 0` where the index is in bounds by construction.
- Dev dependencies are pinned exactly, so that a tool's release breaks no build. A change moves a
  pin.

## Invariants

Each is easy to break silently; the test that holds it is named.

- The runtime exports are exactly those `surface.test.ts` lists, in the ES module and in the
  CommonJS build alike (`surface.test.ts`, `scripts/smoke.sh`).
- **A value is its canonical text, and a read never rewrites a text into one it would accept**: a
  spelling not of the one form is refused (`host.test.ts`, `address.test.ts`).
- **Every form is read and written by a format**, frozen with its options, each read of a whole
  text or of a range `[from, to)`, every index then counted in the text given; a range that is none
  is a `RangeError` of every read, a quiet one too (`format.test.ts`; the suite's reader asks
  no such range).
- **The write rule**: what a format writes, its read reads back as the same value; what its read
  refuses, its write refuses for the same reason, index, constraint and figures, a length included,
  the write judging the length of the text it writes. A write of a record, a URI Template, checks
  its shape and grammar structurally. `isWritable...` answers true exactly where the write answers a
  text, calls no refusal, and answers `false` for what is no value, where the write throws
  `TypeError`. A check tests the value's shape directly and catches nothing: it never throws for the
  value it is given, but what the caller's own code throws. No `try` is in `src/` but `isMap`'s, in
  the expansion, which ESLint's `no-restricted-syntax` holds and `snapshot.test.ts` checks. A check
  and a write read each field of the value once, an array by index over one read of its `length`,
  into a snapshot, and judge and spell the snapshot alone (`format.test.ts`, `snapshot.test.ts`;
  the suite's reader hands plain values, whose reads it cannot count).
- **Octets are read through the runtime's own accessors**, `src/octets.ts`: the intrinsic
  `%TypedArray%.prototype` getters, and each octet by index from a view the library made. A
  detached or out-of-bounds view holds no octets, and a proxy, revoked or not, is no `Uint8Array`
  (`snapshot.test.ts`).
- **A factory reads each option once**, into a copy, `optionsOf` in `src/format.ts`, that it
  judges, keeps and states; a list by index over one read of its `length`. A refusal's methods are
  read once where the format is made, by `refusalOption`, and called with the caller's object as
  `this` (`options.test.ts`).
- **An expansion reads a list once by index**, and a `Map` by the runtime's own `forEach`
  (`snapshot.test.ts`).
- **An absent range bound is `undefined` alone**: `null` is no integer, and a `RangeError`
  (`snapshot.test.ts`).
- **An absent position is `undefined`**, never -1: in a reference's value function and in the
  scheme's end a `constraint` refusal is handed (`format.test.ts`).
- **A refusal of a caller's own is handed what the shape says**: a read's the very text it was
  given, the range, the format and why; a write's the text it would have written, never the value;
  a write's `length` the format, the constraint, the count and the bound; `unwritable` the format
  and a reason of `InternetTextError`'s. Every method of one must be a function, checked when the
  format is made (`format.test.ts`, `tie.test.ts`, and `test/hub/internet.test.ts`, whose caller
  refusals hold what they are handed over every case).
- **A host name is judged by the runtime's Unicode version**, by the owner's ruling
  (ltr8-io/ltr8-internet#24), so two runtimes may differ over a character one does not assign. What
  is derived is what that version's data gives (`unicodeData.test.ts`, on the runtime's version).
- **The derived property reads the character properties alone**, never `normalize` or the case
  mappings, which can be of an older version. A character that such a `normalize` would mishandle is
  judged as unassigned, and every other name as on a runtime of one version (`mixedHost.test.ts`).
  The table of those characters ends at the newest version here, 18.0: a runtime with the properties
  of a later one over an older `normalize` accepts names not in Normalization Form C until the table
  has it.
- **Bidi_Class is one table, of the newest version, and answers as each version from 15.0 does**:
  which characters are marks is the runtime's to answer, and a class that changed is listed with the
  version that changed it (`unicodeData.test.ts`, for every version).
- **The two tables are their generator's** (`npm run check:unicode`), on every host alike.
- **A runtime older than Unicode 15.0, or than every version `@ltr8/unicode-identifier` carries, is
  refused, not guessed at**: a label beyond ASCII throws there from every read. Its character
  properties are asked, and its `normalize` for 15.0 (`host-unicode.test.ts`, on a stand-in for
  each).
- **A label too long by its characters alone is refused for that first**, so that no longer one is
  normalized, judged or encoded, each of which can cost the square of its length (`length.test.ts`).
- **A U-label's other checks are made in the hub's order**, `NOT_NFC` first and
  `CHARACTER_NOT_PERMITTED` last (`unassigned.test.ts`, `test/hub/internet.test.ts`).
- **Every code point Unicode 12.0 assigns derives to IANA's last published value** (`idna.test.ts`,
  against `test/data/`).
- **A U-label's reserved hyphens are its third and fourth characters**, not its third and fourth
  UTF-16 units (`reservedHyphens.test.ts`).
- **A text of a length the options refuse is refused before any of it is read**, as a constraint and
  with no value: a reference, a URI Template, and a mailbox with `allowDotAtomDomain`. A length
  counts code points, a lone surrogate one, so that every port refuses the same texts, and by
  default is at most 8,192, and 1,024 of a mailbox. The constraint carries the figure the length
  was held to as its `bound`, and the text's length in code points as its `count`, the figures a
  caller's refusal is handed; no other constraint has a count. Punycode is held to 256 code points,
  read and written, a limit no option moves: a read past it throws a `PunycodeLimitError` of
  `limit` `TOO_LONG`, `bound` 256 and `index` 0, a write by `writePunycode` the same error with no
  `index`, and `encodePunycode` answers `undefined` (`length.test.ts`, `idna.test.ts`,
  `kinds.test.ts`, `punycode-write.test.ts`). A text holding a lone surrogate, whose Punycode every
  read refuses, `writePunycode` refuses with an `InternetTextError` of `CODE_POINT`, and
  `encodePunycode` answers `undefined`: judged after the count of code points and before any of the
  text is encoded, then the Punycode's length, the hub's order. The quiet forms answer `undefined`
  exactly where the raising ones throw (`idna.test.ts`, `punycode-write.test.ts`).
- **A constraint's `bound` is the figure of the option that was broken**, wherever it is a whole
  number: a length's `minLength` or `maxLength`, a host and port's `minPort` or `maxPort`, a
  network's `minPrefix` or `maxPrefix`, a template's `maxLevel`, the figure a caller's refusal is
  handed for it. A set (`schemes`, `within`, `excluding`) and a network's host bits have none, and
  the error has no such property. No error holds the port, the prefix length or the level read, in
  a field or in its message (`kinds.test.ts`, `no-input.test.ts`).
- **A refusal is of three kinds, by what its receiver must do**: a syntax error, the text must
  change; a constraint, an option moves it; a limit, nothing moves it. Each family that shares a
  syntax error is one union, `...ParserError`, whose guard, `is...ParserError`, is true of each of
  its kinds and of nothing else; the EUIs have one kind and no union, and
  `UriTemplateExpansionError` is in none (`kinds.test.ts`). The hub test maps the README's list of
  limits onto the limit kind, so a case refused with a reason the list names must be answered by
  it (`test/hub/internet.test.ts`).
- **Every other option is judged after the text, in one order**, and options that admit nothing make
  no format (`parsers.test.ts`, `hostPort.test.ts`). The four `refuse...` options, `refuseIdn`,
  `refuseNoPort`, `refuseRelative` and `refuseFragment`, are false where unset and narrow the read:
  each refuses as syntax, with a reason and an index, in its place among the grammar's reasons and
  before every constraint but a length, and a second read that finds a refusal's detail or cause
  again is given them (`parsers.test.ts`, `hostPort.test.ts`, `test/hub/internet.test.ts`). The
  four `allow...` options they replaced, given to a format that took one, of any value but
  `undefined`, are a `TypeError` naming the replacement and never honoured; every other option a
  format does not take is left (`removed-options.test.ts`).
- **A network format always judges host bits, and `parseIpv4Network` and `parseIpv6Network` never
  do** (`parsers.test.ts`).
- **An IPv6 address beside a port is bracketed, and the delimiters are judged before the host**
  (`hostPort.test.ts`).
- **An expansion is US-ASCII and whole**: a refused one returns no part (`uriTemplate.test.ts`).
- **An index is in UTF-16 units, and a refusal that names no position has no `index` field at all**
  (`refusal.test.ts`).
- **Punycode's refusal as data is the one the error carries** (`idna.test.ts`).
- **A host's syntax error holds its IDNA violation frozen**, however the error is made: by a host
  name's or a host's read or write, or as the cause of a host and port's or a mailbox's
  (`host.test.ts`).
- **A host and port's syntax refusal is handed the host's reason**, of a read and of a write: the
  reason of its library error's `cause` under the format's options for `HOST` and `HOST_TOO_LONG`,
  and `undefined` for every other reason (`host-reason.test.ts`).
- **A refusal holds nothing of the input**, by the owner's ruling (ltr8-io/ltr8-internet#49), so
  that it is safe to log: its message, every field, a `detail` and an IDNA violation's `message`
  among them, and every cause hold no character of the text, quoted, named `U+XXXX` or otherwise,
  and no value read from it. A constraint refusal holds its constraint alone, a nested cause is the
  library's own refusal, and no error keeps a host's error as its cause. A caller that shows its
  text quotes it with ltr8-unicode-units' `quote` (`no-input.test.ts`, `refusal-message.test.ts`).
- **Every case of the hub's suite runs and passes, but those of octets that are no UTF-8**, which
  are skipped (`test/hub/internet.test.ts`). Every read takes a `string`, so the port declares that
  it lacks the capability `octets`, and no other. The test asserts how many cases run, how many are
  skipped, and how many times each entry point is asked (`COUNTS` in `test/hub/internet.ts`), each
  figure of the pinned commit. Punycode, the plain reads of a network and the expansion of a
  template have no format, and are asked as the adapter's objects of the library's functions, which
  take no caller refusal, each entry naming the export it calls; why a Punycode write refuses is
  asked of `writePunycode`, whose `PunycodeLimitError` of no index the adapter gives as the refusal
  for a value the form cannot write, as the README's writer's reasons have it.
  The package's functions the adapter calls itself, to make a case's value or to state one read, go
  through the shared reader's `recorded`, each with its figure, and the reader holds every export
  asked or set aside by name with why (`EXPORTS` in `test/hub/internet.ts`). A reason the README's
  listing gives a format that no case of it states is named with why (`UNCASED`). A failing case is
  a defect of the library or of the case, and either is an issue at the hub: neither the reader nor
  the case is bent to pass.
