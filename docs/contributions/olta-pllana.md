# Deklaratë e kontributit individual

**Studentja:** Olta Pllana (GitHub: [oltapllana](https://github.com/oltapllana))  
**Projekti:** 13. Menaxhimi i granteve universitare  
**Ekipi:** Olta Pllana, Qendresa Potoku  
**Repository:** https://github.com/Qendresa-Potoku/university-grant-blockchain

## Pjesa ime

Isha përgjegjëse për smart kontratat e plota dhe testet e tyre, backend-in, lidhjen e faqes me blockchain-in, procesin e përzgjedhjes së fituesve dhe dokumentimin teknik: use cases, arkitekturën, modelin e të dhënave dhe analizën e rreziqeve.

| Pjesa | Skedarët kryesorë | Dëshmia |
|---|---|---|
| Kontrata e përzgjedhjes: rolet, konflikti i interesit, pikëzimi dhe renditja, mbi versionin e parë të Qendresës | `GrantApplicationRegistry.sol` | [f49d288](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f49d288) |
| Kontrata e financimit: thesari, aprovimi i grantit, raportet dhe pagesat me faza | `GrantManagement.sol` | [f49d288](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f49d288) |
| Testet e kontratave, përfshirë sulmin reentrancy | `contracts/test/`, `HostileGrantee.sol` | [f49d288](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f49d288), [PR #4](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/4) |
| Të dhënat demo dhe skripta e deploy-it lokal | `contracts/scripts/` | [f49d288](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f49d288) |
| Lidhja e faqes me kontratat dhe MetaMask | `frontend/src/lib/`, `state/AppContext.tsx` | [9604b0a](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/9604b0a), [bee693d](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/bee693d) |
| Faqja e vlerësuesit: konflikti i interesit dhe pikët | `pages/EvaluatorPage.tsx` | [7479244](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/7479244) |
| Faqja e menaxherit: thirrjet, vlerësuesit, fituesit | `pages/AdminPage.tsx` | [5e426a5](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/5e426a5), [f4a4e5c](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f4a4e5c) |
| Faqet sipas rolit: secila llogari i sheh në meny vetëm faqet e veta | `frontend/src/state/access.ts`, `App.tsx`, `components/Layout.tsx` | [access.test.ts](../../frontend/test/access.test.ts) |
| Backend-i për dokumentet off-chain | `backend/src/app.ts`, `documents.ts` | [PR #1](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/1) |
| Indeksimi i eventeve dhe API-ja | `backend/src/indexer.ts`, `dashboard.ts` | [0e211f3](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/0e211f3) |
| Arkitektura, modeli i të dhënave dhe analiza e rreziqeve | `docs/architecture.md`, `docs/risk-analysis.md` | [PR #4](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/4) |
| Use cases | `docs/use-cases.md` | [PR #7](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/7) |

**Shënim për faqet:** commit-et e mësipërme tregojnë versionin tim të parë. Versioni i tanishëm te `frontend/src/pages/` vjen nga prototipi im i plotë, të cilin Qendresa e integroi në [6d8eb3d](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/6d8eb3d).

## Testet

- **45 teste të kontratave:** rolet dhe tentimet e paautorizuara, afatet, konflikti i interesit, pikëzimi, zgjedhja e fituesve, pagesat dhe sulmi reentrancy.
- **16 teste të backend-it:** ruajtja e dokumenteve, hash-et, indeksimi i eventeve dhe rinisja e blockchain-it.
- **3 teste të frontend-it për faqet sipas rolit:** pa wallet nuk shfaqet asnjë faqe e roleve, secili rol e sheh vetëm faqen e vet, dhe aplikanti që bëhet vlerësues e ruan faqen e aplikantit.
- **Tri kriteret e pranimit të projektit 13** janë të mbuluara me teste: vlerësuesi nuk vlerëson aplikimin e vet, aplikimet pas afatit refuzohen, dhe paguhen vetëm fituesit e aprovuar.

## Rrjedha që do ta demonstroj

Hapja e thirrjes → caktimi i vlerësuesve → deklarimi i konfliktit → pikëzimi → zgjedhja e fituesve.

Do të tregoj edhe si e zbulon aplikacioni një dokument të ndryshuar, dhe si i indekson backend-i eventet.

## Çka bëra vetë

- **Zhvillimi:** implementova dhe zgjerova logjikën e smart kontratave për menaxhimin e aplikimeve, vlerësimin, përzgjedhjen e fituesve dhe financimin e granteve.
- **Siguria:** implementova kontrollet për autorizimin e roleve, konfliktin e interesit dhe mbrojtjen nga sulmet, duke përfshirë testimin e sulmit reentrancy.
- **Backend-i:** zhvillova funksionalitetet për menaxhimin e dokumenteve off-chain, verifikimin e integritetit të tyre dhe indeksimin e eventeve nga blockchain-i.
- **Ndërfaqja:** zhvillova prototipin e faqeve për vlerësuesin dhe menaxherin, si dhe funksionalitetet për komunikimin me smart kontratat.
- **Testimi:** përgatita teste për smart kontratat dhe backend-in, duke verifikuar funksionalitetet dhe rastet e mundshme të keqpërdorimit.
- **Dokumentimi:** përgatita dokumentimin e arkitekturës së sistemit, modelit të të dhënave, rasteve të përdorimit dhe analizës së rreziqeve.
- **Kërkesat dhe planifikimi:** dhashë kërkesat për rolet, kriteret me peshat 30/25/25/20, konfliktin e interesit, pagesat në tri faza (40/30/30) dhe shfaqjen e faqeve sipas rolit, dhe vendosa radhën e punëve të mia.
- **Prova:** e provova aplikacionin me MetaMask.
- **Bashkëpunimi:** koordinova me Qendresën ndarjen e përgjegjësive, integrimin e pjesëve të zhvilluara dhe bashkimin e ndryshimeve në repository.
- **GitHub:** menaxhova ndryshimet përmes Pull Request-ave, duke kontribuar në PR-të #1, #4, #5, #6 dhe #7.

## Ndihma e jashtme

Gjatë zhvillimit të projektit kam përdorur Claude (Anthropic) si mjet asistues për implementimin e kodit, përgatitjen e testeve dhe dokumentimin teknik. Kam përdorur këtë mjet për të shqyrtuar zgjidhjet teknike, për të identifikuar dhe korrigjuar gabimet, si dhe për të përmirësuar implementimin sipas kërkesave të projektit. Kodi dhe funksionalitetet janë shqyrtuar dhe testuar gjatë zhvillimit.

**Libraritë kryesore:** OpenZeppelin Contracts, Hardhat, viem, ethers.js, React, Vite, Express.

**Data:** 13/12/2026  
**Nënshkrimi:** O.P.
