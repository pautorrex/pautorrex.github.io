# Eleccions a les Illes Balears: anàlisi

Anàlisi de transferències de vot i geografia electoral de les generals a Balears
(2023 → 29-N 2026) i perfil socioeconòmic de les seccions censals.

Aquesta carpeta comença per `_`, així que GitHub Pages (Jekyll) **no la publica**.
La pàgina web és a `/eleccions/` (publicació del blog).

## Com regenerar les dades

Cal R (>= 4.2) amb `data.table`, `readxl`, `jsonlite` i `lphom`. Des de l'arrel del repositori:

```
Rscript _analisi/scripts/01_generals_seccions.R
Rscript _analisi/scripts/02_generals_2026_eldiario.R
Rscript _analisi/scripts/03_transferencies.R
Rscript _analisi/scripts/04_perfils.R
```

Els fitxers descarregats van a `dades/brutes/` (ignorat per git), els nets a `dades/netes/`
i els resultats de l'anàlisi a `dades/resultats/`.

## Fonts

| Dades | Font | Nivell | Llicència / nota |
|---|---|---|---|
| Generals 2016, abr. 2019, nov. 2019, 2023 | Spanish Electoral Archive (Pavía, Aybar i Pérez), [doi:10.7910/DVN/0GPRYW](https://doi.org/10.7910/DVN/0GPRYW) | secció censal | CC-BY 4.0. Oficial (Interior) |
| Generals 29-N 2026 | elDiario.es: CSV de seccions (`datos.eldiario.es/…/datos-censales-generales-2611.csv`) i API municipal (`elecciones-api.eldiario.es/data/2611/…`) | secció censal i municipi | **Provisional** (escrutini de la nit, 100%) |
| Renda i demografia 2024 | INE, Atlas de Distribución de Renta de los Hogares: taules de Balears 30887 (renda), 30888 (fonts d'ingrés), 30895 (demografia), `ine.es/jaxiT3/files/t/es/csv_bdsc/<taula>.csv` | secció censal | L'IBESTAT no publica renda per secció |

El cens de 2021 per secció (`ine.es/censos2021/C2021_Indicadores.csv`, amb estudis i
habitatges) **no s'usa**: les columnes són codis (`t1_1`…`t22_5`) i l'INE no en publica
el diccionari.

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
| Sumar Més | 1,2 | 11,8 | 0,8 | **82,7** | 0,7 |
| Abstenció | 2,9 | 11,1 | 7,4 | 1,1 | **73,6** |

(PSOE → blanc i nul 5,7% i PSOE → SALF 2,2% no surten a la taula.)

**Robustesa.** `lphom` i `tslphom` difereixen com a molt 4,2 punts. Per municipis
(67 unitats) canvien bastant les files petites i alguns fluxos mitjans: Sumar Més → PSOE
passa d'11,8% a 2,2% i PP → Vox de 2,7% a 10,2%. Les files **Altres**, **Blanc i nul**
i **Nous al cens** són poc fiables (pocs vots, molt sensibles a les unitats): no s'han
d'interpretar. Són estimacions ecològiques, no fluxos observats, i no tenen intervals
de confiança. Es poden calcular amb `lphom::confidence_intervals_pjk` (bootstrap).

### Per què no per illes

Es va provar i es va descartar: fora de Mallorca hi ha massa poques unitats i es perd
massa potència estadística.

- Sumant les matrius per unitat de `tslphom` (`VTM.votes.units`), les illes quadren amb
  els seus resultats però copien la matriu de Balears (p. ex. Altres → PSOE 44,7% a totes).
- Estimant cada illa per separat, Menorca (55 unitats) i Eivissa (74) donen fluxos
  inversemblants (Eivissa: Sumar Més → Vox 24%; Menorca: Vox → PP 12%). Formentera (6) no
  es pot estimar. Mallorca (527) surt pràcticament igual que Balears.

## Tipus de secció (`04_perfils.R`)

- Variables (ADRH 2024): renda neta per persona, % de població estrangera (100 − % espanyola)
  i % dels ingressos que són prestacions d'atur (indicador de feina de temporada). L'edat
  mitjana i les llars unipersonals es van provar i es van treure.
- Les 675 seccions de l'ADRH 2024 encaixen totes amb les 662 unitats electorals; si una
  unitat agrupa seccions, mitjana ponderada per població. 1 unitat sense renda i 1 sense
  prestacions (secret estadístic): queden fora d'aquella variable.
- Quintils d'unitats (mida igual). Per grup: % de vot sobre vàlids (candidatures + blanc)
  i participació, el 29-N i canvi en punts respecte a 2023 (Ara Més Front Ampli vs Sumar Més;
  SALF no es presentava). Interval del 95% per bootstrap d'unitats (1.000 rèpliques).
- Diferències entre el 5è i el 1r quintil (vot del 29-N, punts):

| Variable | PP | PSOE | Vox | AMFA | SALF | Participació |
|---|---|---|---|---|---|---|
| Renda | +12,5 | −7,4 | −4,8 | +1,1 | −1,3 | +8,6 |
| Prestacions d'atur | −9,9 | +8,7 | +2,3 | −2,5 | +1,4 | −11,6 |
| Població estrangera | +0,8 | +3,0 | −1,2 | −2,4 | +0,1 | −9,9 |

- És descriptiu i a nivell de secció: no permet dir com voten les persones (fal·làcia
  ecològica), i moltes variables estan correlacionades entre si.

## Pàgina web (`/eleccions/`)

- `eleccions/index.html`: HTML, CSS i JavaScript sense dependències externes. Llegeix
  `eleccions/dades/fluxos_2023_2026.json` (de `03`) i `eleccions/dades/perfils.json`
  (de `04`), que els scripts regeneren quan s'executen amb les carpetes per defecte.
- Estil editorial (fons blanc, Newsreader per al text i Libre Franklin per als gràfics,
  de Google Fonts; pestanyes de text en lloc de botons). Es manté la barra del blog.
- Al principi, "Les claus": PP, PSOE, Vox, Ara Més Front Ampli i la participació;
  totes les xifres es calculen dels dos JSON.
- Targeta per a xarxes: `eleccions/targeta.png` (1200×630), generada amb `05_targeta.R`.
- Sankey en SVG: selector de partit amb panell de detall, "Amaga els que repeteixen",
  tooltip per flux i taula completa. No es dibuixen els fluxos de menys de 1.000 vots.
- Tipus de secció: selector de variable, "Vot del 29-N" / "Canvi des de 2023", ressaltat
  de partit, línies amb interval del 95%, etiquetes directes i taula. La participació va
  en un gràfic a part (una sola escala per gràfic).
- Colors (validats per a daltonisme amb `--pairs all`): PP `#1A5FA8`, PSOE `#B8192F`,
  Vox `#7DBE3C`, Sumar Més / Ara Més Front Ampli `#D873B8`, SALF `#A87A0C`; la resta, grisos.
  Vox i Sumar Més no arriben a 3:1 de contrast amb el fons: per això totes les barres
  porten etiqueta i hi ha la taula.
- Per provar-la en local cal un servidor (el `fetch` no funciona amb `file://`), per
  exemple `python -m http.server` des de l'arrel del repositori.

## Següents passos

1. Verificar `partits_balears.csv` per a 2016 i 2019 (on va Més). El 2023 la candidatura a
   Balears era Sumar Més (inclou Més) i el 2026 és Ara Més Front Ampli.
2. Intervals de confiança de la matriu (`confidence_intervals_pjk`).
3. Estudis i habitatges no principals per secció, si l'INE publica el diccionari del cens 2021.
4. Model `xgboost` + SHAP del canvi de vot per secció.
5. Substituir el 29-N provisional pels resultats oficials per mesa quan surtin.
