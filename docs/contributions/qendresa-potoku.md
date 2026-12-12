
# Deklaratë e kontributit individual

**Studentja:** Qendresa Potoku (GitHub: [Qendresa-Potoku](https://github.com/Qendresa-Potoku))  
**Projekti:** 13. Menaxhimi i granteve universitare  
**Ekipi:** Olta Pllana, Qendresa Potoku  
**Repository:** https://github.com/Qendresa-Potoku/university-grant-blockchain

## Pjesa ime

Isha përgjegjëse për versionin fillestar të smart kontratave, dizajnin dhe zhvillimin e ndërfaqes së aplikacionit, procesin e aplikimit për grante, menaxhimin e financimit dhe disbursimit, si dhe deployment-in dhe integrimin e sistemit me rrjetin Ethereum Sepolia.

| Pjesa | Skedarët kryesorë | Dëshmia |
|---|---|---|
| Implementimi fillestar i smart kontratave | `GrantApplicationRegistry.sol`, `GrantManagement.sol` | [844c609](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/844c609) |
| Dashboard-i publik i granteve | Frontend – Public Dashboard | [26fab86](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/26fab86) |
| Dorëzimi i aplikimeve përmes MetaMask | Frontend – Applicant | [ab28784](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/ab28784) |
| Hapësira e punës së aplikuesit | `ApplicantPage.tsx` | [3f00ca7](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/3f00ca7) |
| Menaxhimi dhe aprovimi i financimit të granteve | `AdminPage.tsx` | [4ecf985](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/4ecf985) |
| Dorëzimi i raporteve të progresit | Frontend – Applicant | [b25a53c](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/b25a53c) |
| Regjistri i auditimit të blockchain-it | Frontend – Audit Log | [b632e82](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/b632e82) |
| Detajet e granteve dhe historiku i pagesave | Frontend – Grant Details | [62afa04](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/62afa04) |
| Dokumentimi i konfigurimit dhe nisjes së projektit | `README.md`, `package.json` | [c1aa763](https://github.com/Qendresa-Potoku/university-grant-blockchain/commit/c1aa763) |
| Deployment dhe integrimi me Sepolia | Konfigurimi i frontend-it dhe backend-it | `feat/sepolia-integration` |
| Rregullimi i ndërrimit të llogarive në MetaMask | `AppContext.tsx`, `walletSync.ts` | `feat/sepolia-integration` |

## Testet

- Testimi manual i funksionaliteteve të aplikuesit dhe administratorit përmes MetaMask.
- Testimi i deployment-it të të dyja smart kontratave në Ethereum Sepolia.
- Verifikimi i transaksioneve përmes Sepolia Etherscan.
- Testimi i integrimit të frontend-it dhe backend-it me rrjetin Sepolia.
- Testimi i ndërrimit të llogarive në MetaMask dhe shtimi i 3 testeve automatike për sinkronizimin e wallet-it.
- Ekzekutimi i paketës së plotë të testimit me 64 teste të kaluara me sukses.

## Rrjedha që do ta demonstroj

Dorëzimi i aplikimit → aprovimi i grantit → disbursimi fillestar → dorëzimi i raporteve → aprovimi i raporteve → pagesat sipas etapave → verifikimi i historikut të transaksioneve.

Gjithashtu, do të demonstroj integrimin e aplikacionit me Ethereum Sepolia dhe verifikimin e transaksioneve në Etherscan.

## Çka bëra vetë

- **Zhvillimi:** Punova në versionin fillestar të kontratave dhe në funksionalitetet e ndërfaqes për aplikuesit, financimin dhe monitorimin e granteve.
- **Dizajni:** Përcaktova strukturën dhe organizimin vizual të ndërfaqes së aplikacionit.
- **Deployment:** Konfigurova rrjetin Sepolia, realizova deployment-in e kontratave dhe verifikova transaksionet në Etherscan.
- **Testimi:** Testova funksionalitetet e aplikacionit dhe identifikova problemet gjatë integrimit me MetaMask dhe Sepolia.
- **Bashkëpunimi:** Koordinova me Oltën ndarjen e përgjegjësive dhe integrimin e pjesëve të projektit.
- **GitHub:** Menaxhova kontributet e mia përmes commit-eve dhe organizimit të ndryshimeve në repository.

## Ndihma e jashtme

Gjatë zhvillimit dhe testimit të projektit kam përdorur ChatGPT dhe GitHub Copilot për asistencë në implementim, identifikimin dhe zgjidhjen e gabimeve teknike, debugging dhe verifikimin e funksionaliteteve. Këto mjete kanë ndihmuar gjithashtu në përgatitjen e dokumentimit.

**Libraritë kryesore:** OpenZeppelin Contracts, Hardhat, viem, ethers.js, React, Vite, Express.

**Data:** 12/12/2026  
**Nënshkrimi:** Q.P.
