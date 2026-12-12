# Deklaratë e kontributit individual

**Studentja:** Olta Pllana (GitHub: [oltapllana](https://github.com/oltapllana))  
**Projekti:** 13. Menaxhimi i granteve universitare  
**Ekipi:** Olta Pllana, Qendresa Potoku  
**Repository:** https://github.com/Qendresa-Potoku/university-grant-blockchain

## Pjesa ime

Isha përgjegjëse për përzgjedhjen e fituesve, nga hapja e thirrjes deri te renditja, për backend-in dhe për testet e kontratave.

| Pjesa | Skedarët kryesorë | Dëshmia |
|---|---|---|
| Smart kontratat, mbi versionin e parë të Qendresës | `GrantApplicationRegistry.sol`, `GrantManagement.sol` | [f49d288](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f49d288) |
| Lidhja e faqes me blockchain-in dhe MetaMask | `frontend/src/lib/`, `state/AppContext.tsx` | [9604b0a](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/9604b0a), [bee693d](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/bee693d) |
| Faqja e vlerësuesit: konflikti i interesit dhe pikët | `EvaluatorPage.tsx` | [7479244](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/7479244) |
| Faqja e menaxherit: thirrjet, vlerësuesit, fituesit | `AdminPage.tsx`, `CreateCallForm.tsx` | [5e426a5](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/5e426a5), [f4a4e5c](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/f4a4e5c) |
| Backend-i për dokumentet off-chain | `backend/src/app.ts`, `documents.ts` | [PR #1](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/1) |
| Indeksimi i eventeve dhe API-ja | `backend/src/indexer.ts`, `dashboard.ts` | [0e211f3](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/0e211f3) |
| Arkitektura, modeli i të dhënave, rreziqet | `docs/` | [PR #4](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/4) |
| Aktiviteti i programit në faqen kryesore | `ProgrammeActivity.tsx` | [PR #5](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/5) |

## Testet

- `contracts/test/`: 45 teste, përfshirë tentimet e paautorizuara, konfliktin e interesit, vlerësimin e aplikimit të vet dhe sulmin reentrancy ([PR #4](https://github.com/Qendresa-Potoku/university-grant-blockchain/pull/4))
- `backend/test/`: 16 teste për dokumentet dhe eventet

## Rrjedha që do ta demonstroj

Hapja e thirrjes → caktimi i vlerësuesve → deklarimi i konfliktit → pikëzimi → zgjedhja e fituesve.

## Çka bëra vetë

- **Kërkesat:** dhashë kërkesat mbi të cilat u ndërtua pjesa ime: rolet, katër kriteret me peshat 30/25/25/20, rregullat për konfliktin e interesit dhe pagesat në tri faza (40/30/30).
- **Planifikimi:** e krahasova projektin me udhëzuesin e lëndës, gjeta çka mungonte dhe vendosa radhën e punëve.
- **Bashkëpunimi:** koordinova me Qendresën ndarjen e pjesëve, dhe vendosa që faqet e mia të përshtaten me dizajnin e saj.
- **GitHub:** kalova punën në branches dhe Pull Requests, dhe hapa e bashkova PR-të #1, #4 dhe #5.

## Ndihma e jashtme

Kodi, testet dhe dokumentimi në tabelën më lart u shkruan me ndihmën e Claude (Anthropic), një asistent AI, sipas kërkesave të mia. Edhe kjo deklaratë u përgatit si draft me të.

**Libraritë kryesore:** OpenZeppelin Contracts, Hardhat, viem, ethers.js, React, Vite, Express.

**Data:** 12/12/2026  
**Nënshkrimi:** O.P
