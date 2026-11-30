# Eleccions a les Illes Balears: anàlisi

Anàlisi de transferències de vot i geografia electoral de les generals a Balears
(2023 → 29-N 2026), per a tot Balears i per illes.

Aquesta carpeta comença per `_`, així que GitHub Pages (Jekyll) **no la publica**.
La pàgina web anirà a `/eleccions/`.

## Com regenerar les dades

Cal R (>= 4.2) amb `data.table`, `readxl`, `jsonlite` i `lphom`. Des de l'arrel del repositori:

```
Rscript _analisi/scripts/01_generals_seccions.R
Rscript _analisi/scripts/02_generals_2026_eldiario.R
Rscript _analisi/scripts/03_transferencies.R
```

Els fitxers descarregats van a `dades/brutes/` (ignorat per git), els nets a `dades/netes/`
i els resultats de l'anàlisi a `dades/resultats/`.

## Fonts

| Dades | Font | Nivell | Llicència / nota |
|---|---|---|---|
| Generals 2016, abr. 2019, nov. 2019, 2023 | Spanish Electoral Archive (Pavía, Aybar i Pérez), [doi:10.7910/DVN/0GPRYW](https://doi.org/10.7910/DVN/0GPRYW) | secció censal | CC-BY 4.0. Oficial (Interior) |
| Generals 29-N 2026 | elDiario.es: CSV de seccions (`datos.eldiario.es/…/datos-censales-generales-2611.csv`) i API municipal (`elecciones-api.eldiario.es/data/2611/…`) | secció censal i municipi | **Provisional** (escrutini de la nit, 100%) |

La web d'Infoelectoral (Interior) té un control antibots (Cloudflare) i no es pot
descarregar amb script. Quan publiquin els resultats **oficials per mesa** del 29-N,
cal baixar-los a mà des del navegador i afegir un script que els llegeixi.

## Fitxers nets

- `generals_seccions.csv`: `eleccio, data, cod_seccio, cod_mun, municipi, cens, sigles, vots`.
  Una fila per secció × elecció × candidatura. Inclou `BLANC`, `NUL` i `ABSTENCIO`.
- `generals_resum.csv`: totals per elecció.
- `generals_2026_seccions.csv`: el mateix format per al 29-N, per secció (686 seccions; `municipi` buit).
- `generals_2026_municipis.csv`: el mateix, per municipi i sense `cod_seccio`.
- `validacio_2023_eldiario_sea.csv`: comparació de les dues fonts per a 2023.
- `../dades/partits_balears.csv`: equivalències de sigles → grup. **Esborrany**: cal
  verificar quines coalicions inclouen Més a cada elecció.

## Decisions i comprovacions

- **CERA exclòs** (municipi 999), com a l'anàlisi de referència. El cens és el resident.
- El codi de secció és el CUSEC de l'INE (10 dígits: prov + mun + districte + secció),
  per poder-lo creuar amb l'atles de renda i el cens de 2021.
- `readxl` s'ha de llegir amb `col_types = "text"`. Si no, endevina el tipus amb les primeres
  files (d'altres províncies) i converteix en NA els vots de partits només balears
  (Més, El Pi). Els scripts comproven que la suma de partits = vots a candidatures.
- **Validació d'elDiario**: per a 2023 coincideix vot per vot amb l'SEA en tots els
  partits i municipis. Només hi ha 13 persones de diferència de cens en 3 municipis.
  El seu CSV de seccions de 2023 també coincideix amb l'SEA secció per secció
  (mateixes 670 seccions, mateixos votants; cens lleugerament diferent a 16).
  El 2026, la suma de seccions coincideix exactament amb el fitxer municipal.

| | Seccions | Municipis | Cens | Participació |
|---|---|---|---|---|
| 2016 | 653 | 67 | 749.055 | 62,6% |
| abr. 2019 | 662 | 67 | 774.103 | 67,6% |
| nov. 2019 | 662 | 67 | 778.849 | 58,7% |
| 2023 | 670 | 67 | 795.902 | 63,6% |
| 29-N 2026 (prov.) | 686 | 67 | 828.558 | 72,7% |

## Seccions que canvien entre 2023 i 2026

El 2026 hi ha 17 seccions noves i 1 que ja no hi és (sobretot divisions de seccions grans).
Per a la matriu de transferències calen unitats comunes: les seccions idèntiques es
fan servir tal qual i les que han canviat s'agreguen al grup mínim que les contingui
(p. ex. municipi + districte).

## Transferències 2023 → 2026 (`03_transferencies.R`)

- **Unitats:** 662 (670 seccions de 2023 / 686 de 2026). Les 48 seccions noves,
  desaparegudes o amb el cens >15% amunt o avall s'ajunten dins del seu districte.
- **Mètode principal:** `lphom::tslphom` amb `new_and_exit_voters = "raw"`. HETe = 4,97.
- **Contrast:** `lphom` (una sola matriu, HETe = 8,69) i `tslphom` amb els 67 municipis.
- Ràtio grans (% de l'origen, tslphom per seccions):

| De 2023 → a 2026 | PP | PSOE | Vox | Ara Més Front Ampli | Abstenció |
|---|---|---|---|---|---|
| PP | **94,9** | 0,4 | 2,7 | 0,2 | 0,5 |
| PSOE | 7,7 | **74,6** | 7,8 | 0,2 | 0,4 |
| Vox | 3,9 | 0,1 | **94,3** | 0,0 | 0,0 |
| Sumar | 1,2 | 11,8 | 0,8 | **82,7** | 0,7 |
| Abstenció | 2,9 | 11,1 | 7,4 | 1,1 | **73,6** |

(PSOE → blanc i nul 5,7% i PSOE → SALF 2,2% no surten a la taula.)

**Robustesa.** `lphom` i `tslphom` difereixen com a molt 4,2 punts. Per municipis
(67 unitats) canvien bastant les files petites i alguns fluxos mitjans: Sumar → PSOE
passa d'11,8% a 2,2% i PP → Vox de 2,7% a 10,2%. Les files **Altres**, **Blanc i nul**
i **Nous al cens** són poc fiables (pocs vots, molt sensibles a les unitats): no s'han
d'interpretar. Són estimacions ecològiques, no fluxos observats, i no tenen intervals
de confiança. Es poden calcular amb `lphom::confidence_intervals_pjk` (bootstrap).

### Per illes

La matriu de cada illa és la suma de les matrius per unitat de `tslphom`
(`VTM.votes.units`). Quadra amb els resultats reals de cada illa i amb el total de
Balears, però totes parteixen de la matriu global: **les diferències entre illes
queden esmorteïdes** (p. ex. Altres → PSOE surt 44,7% a totes). Estimar cada illa per
separat es va provar i és massa inestable fora de Mallorca: a Eivissa (74 unitats)
sortia Sumar → Vox 24%, i a Menorca (55) Vox → PP 12%. Formentera (6 unitats) no es
pot estimar sola. Mallorca per separat surt pràcticament igual que agregada.

| Illa | Unitats | Cens 2026 |
|---|---|---|
| Mallorca | 527 | 644.847 |
| Menorca | 55 | 75.785 |
| Eivissa | 74 | 100.554 |
| Formentera | 6 | 7.372 |

## Pàgina web (`/eleccions/`)

- `eleccions/index.html`: HTML, CSS i JavaScript sense dependències externes. Llegeix
  `eleccions/dades/fluxos_2023_2026.json`, que `03_transferencies.R` regenera quan
  s'executa amb les carpetes per defecte.
- JSON: `ambits` (Illes Balears, Mallorca, Menorca, Eivissa, Formentera), cadascun amb
  cens, resultats reals i fluxos; cada flux és `[origen, desti, vots, pct_origen]`.
- Sankey dibuixat en SVG. Selector d'illa i de partit (amb panell de detall), opció
  "Amaga els que repeteixen", tooltip per flux i taula completa. No es dibuixen els
  fluxos de menys d'un ~0,12% del cens (1.000 vots a Balears, 9 a Formentera); són a
  la taula. Els textos del principi són sempre de tot Balears i es calculen del JSON.
- Colors (validats per a daltonisme amb `--pairs all`): PP `#1A5FA8`, PSOE `#B8192F`,
  Vox `#7DBE3C`, Sumar / Ara Més Front Ampli `#D873B8`, SALF `#A87A0C`; la resta, grisos.
  Vox i Sumar no arriben a 3:1 de contrast amb el fons: per això totes les barres
  porten etiqueta i hi ha la taula.
- Per provar-la en local cal un servidor (el `fetch` no funciona amb `file://`), per
  exemple `python -m http.server` des de l'arrel del repositori.

## Següents passos

1. Verificar `partits_balears.csv` (on va Més a 2016 i 2023; el 2026 és Ara Més Front Ampli).
2. Intervals de confiança de la matriu (`confidence_intervals_pjk`).
3. Variables socioeconòmiques per secció (INE: atles de renda, cens 2021; IBESTAT; turisme).
4. Quintils per tipus de secció i model `xgboost` + SHAP.
5. Enllaçar `/eleccions/` des de la pàgina principal.
