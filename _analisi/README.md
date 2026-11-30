# Eleccions a les Illes Balears: anàlisi

Anàlisi de transferències de vot i geografia electoral de les generals a Balears
(2023 → 29-N 2026), inspirada en <https://paugrau.cat/eleccions/>.

Aquesta carpeta comença per `_`, així que GitHub Pages (Jekyll) **no la publica**.
La pàgina web anirà a `/eleccions/`.

## Com regenerar les dades

Cal R (>= 4.2) amb `data.table`, `readxl` i `jsonlite`. Des de l'arrel del repositori:

```
Rscript _analisi/scripts/01_generals_seccions.R
Rscript _analisi/scripts/02_generals_2026_eldiario.R
```

Els fitxers descarregats van a `dades/brutes/` (ignorat per git) i els nets a `dades/netes/`.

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

## Següents passos

1. Verificar `partits_balears.csv`.
2. Primera matriu 2023 → 2026 per municipi amb `lphom` / `tslphom`.
3. Variables socioeconòmiques per secció (INE: atles de renda, cens 2021; IBESTAT; turisme).
4. Quintils per tipus de secció i model `xgboost` + SHAP.
5. Pàgina a `/eleccions/`.
