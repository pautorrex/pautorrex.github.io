# 04_perfils.R
# Quin tipus de secció vota cada partit? Vot del 29-N i canvi des de juliol de 2023 segons
# característiques socioeconòmiques de cada secció censal (Illes Balears).
#
# Font socioeconòmica: INE, Atlas de Distribución de Renta de los Hogares (ADRH), 2024,
#   taules de les Illes Balears: 30887 (renda), 30888 (fonts d'ingrés), 30895 (demografia).
#   https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/<taula>.csv
#   (El cens de 2021 per secció, C2021_Indicadores.csv, no s'usa: l'INE no publica el
#   diccionari de les columnes.)
#
# Unitats: les 662 de 03_transferencies.R (transferencies_unitats.csv), per poder comparar
# 2023 i 2026 a les mateixes unitats. Si una unitat agrupa seccions, els seus indicadors són
# la mitjana ponderada per població.
#
# Per a cada variable, les unitats es parteixen en 5 grups iguals (quintils). Per a cada
# grup: % de vot de cada partit sobre vots vàlids (candidatures + blanc) i participació,
# el 29-N i el canvi en punts respecte a 2023. Interval del 95% per bootstrap de les unitats.
#
# Ús:  Rscript 04_perfils.R [carpeta_netes] [carpeta_resultats] [carpeta_brutes_ine]
# Sortides: perfils_quintils.csv i perfils.json (a resultats; el JSON també a /eleccions/dades/)

suppressPackageStartupMessages({
  library(data.table)
  library(jsonlite)
})
set.seed(29112026)

args <- commandArgs(trailingOnly = TRUE)
script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
dir_netes <- if (length(args) >= 1) args[1] else file.path(script_dir, "..", "dades", "netes")
dir_sort  <- if (length(args) >= 2) args[2] else file.path(script_dir, "..", "dades", "resultats")
dir_ine   <- if (length(args) >= 3) args[3] else file.path(script_dir, "..", "dades", "brutes", "ine")
dir.create(dir_ine, recursive = TRUE, showWarnings = FALSE)

# --- 1. Dades de l'INE -----------------------------------------------------------------
llegeix_ine <- function(taula, any = 2024) {
  f <- file.path(dir_ine, paste0(taula, ".csv"))
  if (!file.exists(f))
    download.file(sprintf("https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/%d.csv", taula), f,
                  mode = "wb", quiet = TRUE)
  x <- fread(f, sep = ";", colClasses = "character", encoding = "UTF-8")
  setnames(x, c("mun", "dist", "secc", "indicador", "periode", "valor"))
  x <- x[periode == as.character(any) & grepl("^07\\d{8} ", secc)]
  x[, `:=`(cod_seccio = substr(secc, 1, 10),
           valor = as.numeric(sub(",", ".", gsub(".", "", valor, fixed = TRUE), fixed = TRUE)))]
  x[, .(cod_seccio, indicador, valor)]
}
ine <- rbind(llegeix_ine(30887), llegeix_ine(30888), llegeix_ine(30895))
w <- dcast(ine, cod_seccio ~ indicador, value.var = "valor")

VARS <- list(
  list(id = "renda", col = "Renta neta media por persona", nom = "Renda per persona",
       unitat = "€", desc = "Renda neta mitjana per persona, 2024", transf = identity),
  list(id = "estrangers", col = "Porcentaje de población española", nom = "Població estrangera",
       unitat = "%", desc = "% de població de nacionalitat estrangera, 2024", transf = function(v) 100 - v),
  list(id = "edat", col = "Edad media de la población", nom = "Edat mitjana",
       unitat = "anys", desc = "Edat mitjana de la població, 2024", transf = identity),
  list(id = "unipersonals", col = "Porcentaje de hogares unipersonales", nom = "Llars d'una persona",
       unitat = "%", desc = "% de llars amb una sola persona, 2024", transf = identity),
  list(id = "atur", col = "Fuente de ingreso: prestaciones por desempleo", nom = "Prestacions d'atur",
       unitat = "%", desc = "% dels ingressos que són prestacions d'atur, 2024 (indicador de feina de temporada)",
       transf = identity)
)
soc <- w[, c(list(cod_seccio = cod_seccio, pob = `Población`),
             setNames(lapply(VARS, function(v) v$transf(get(v$col))), sapply(VARS, `[[`, "id")))]

# --- 2. Unitats i vots -----------------------------------------------------------------
u <- fread(file.path(dir_sort, "transferencies_unitats.csv"), colClasses = "character")[, .(cod_seccio, unitat)]
soc <- merge(soc, u, by = "cod_seccio", all.x = TRUE)
cat(sprintf("Seccions ADRH 2024: %d | sense unitat electoral: %d\n", nrow(soc), soc[is.na(unitat), .N]))
if (soc[is.na(unitat), .N]) print(soc[is.na(unitat), .(cod_seccio, pob)])
ids <- sapply(VARS, `[[`, "id")
soc_u <- soc[!is.na(unitat), c(list(pob = sum(pob, na.rm = TRUE)),
  lapply(.SD, function(v) weighted.mean(v, pob, na.rm = TRUE))), by = unitat, .SDcols = ids]

grups <- fread(file.path(script_dir, "..", "dades", "partits_balears.csv"), encoding = "UTF-8")
cc <- list(character = c("cod_seccio", "cod_mun"))
vots <- function(fitxer, el) {
  d <- fread(file.path(dir_netes, fitxer), colClasses = cc, encoding = "UTF-8")[eleccio == el]
  g <- rbind(grups[eleccio == el], grups[eleccio == "*"])
  d <- merge(d, g[, .(sigles, grup)], by = "sigles")
  d <- merge(d, u, by = "cod_seccio")
  dcast(d, unitat ~ grup, value.var = "vots", fun.aggregate = sum, fill = 0)
}
v23 <- vots("generals_seccions.csv", "G2023")
v26 <- vots("generals_2026_seccions.csv", "G2026")
PARTITS <- c(PP = "PP", PSOE = "PSOE", VOX = "Vox", ESQUERRA = "Ara Més Front Ampli", SALF = "SALF")
prep <- function(v) {
  for (p in setdiff(names(PARTITS), names(v))) v[, (p) := 0]
  v[, `:=`(valids = rowSums(.SD) - NUL - ABSTENCIO, votants = rowSums(.SD) - ABSTENCIO,
           cens = rowSums(.SD)), .SDcols = setdiff(names(v), "unitat")]
  v[, c("unitat", names(PARTITS), "valids", "votants", "cens"), with = FALSE]
}
v23 <- prep(v23); v26 <- prep(v26)
D <- merge(soc_u, merge(v23, v26, by = "unitat", suffixes = c("_23", "_26")), by = "unitat")
cat(sprintf("Unitats amb dades socioeconòmiques i electorals: %d de %d\n", nrow(D), uniqueN(u$unitat)))

# --- 3. Quintils -----------------------------------------------------------------------
# Mesures (sobre un conjunt d'unitats): % de vot sobre vàlids i participació
mesures <- function(d) {
  r26 <- c(sapply(names(PARTITS), function(p) 100 * sum(d[[paste0(p, "_26")]]) / sum(d$valids_26)),
           PART = 100 * sum(d$votants_26) / sum(d$cens_26))
  r23 <- c(sapply(names(PARTITS), function(p) 100 * sum(d[[paste0(p, "_23")]]) / sum(d$valids_23)),
           PART = 100 * sum(d$votants_23) / sum(d$cens_23))
  list(vot = r26, canvi = r26 - r23)
}
B <- 1000
total <- mesures(D)
res <- list(); js_vars <- list()
for (v in VARS) {
  # l'INE no publica alguns valors (secret estadístic): aquestes unitats queden fora
  Dv <- D[!is.na(D[[v$id]])]
  if (nrow(Dv) < nrow(D)) cat(sprintf("%s: %d unitats sense dada\n", v$id, nrow(D) - nrow(Dv)))
  x <- Dv[[v$id]]
  q <- cut(rank(x, ties.method = "first"), breaks = 5, labels = FALSE)
  quint <- list()
  for (k in 1:5) {
    d <- Dv[q == k]
    m <- mesures(d)
    bs <- replicate(B, { s <- d[sample.int(nrow(d), replace = TRUE)]; unlist(mesures(s)) })
    lo <- apply(bs, 1, quantile, 0.025); hi <- apply(bs, 1, quantile, 0.975)
    for (tipus in c("vot", "canvi")) for (p in names(m[[tipus]])) {
      nm <- paste(tipus, p, sep = ".")
      res[[length(res) + 1]] <- data.table(variable = v$id, quintil = k, tipus = tipus,
        partit = if (p == "PART") "Participació" else PARTITS[[p]],
        valor = m[[tipus]][[p]], lo = lo[[nm]], hi = hi[[nm]])
    }
    quint[[k]] <- list(q = k, min = min(x[q == k]), max = max(x[q == k]), unitats = nrow(d),
                       poblacio = sum(d$pob))
  }
  js_vars[[length(js_vars) + 1]] <- list(id = v$id, nom = v$nom, unitat = v$unitat, desc = v$desc,
                                         unitats = nrow(Dv), quintils = quint)
}
res <- rbindlist(res)
fwrite(res, file.path(dir_sort, "perfils_quintils.csv"))

# resum per pantalla: diferència entre el quintil 5 i l'1 (punts), vot del 29-N
cat("\nDiferència Q5 - Q1 en el % de vot del 29-N (punts):\n")
print(dcast(res[tipus == "vot", .(d = round(valor[quintil == 5] - valor[quintil == 1], 1)),
                by = .(variable, partit)], variable ~ partit, value.var = "d"))
cat("\nDiferència Q5 - Q1 en el canvi des de 2023 (punts):\n")
print(dcast(res[tipus == "canvi", .(d = round(valor[quintil == 5] - valor[quintil == 1], 1)),
                by = .(variable, partit)], variable ~ partit, value.var = "d"))

# --- 4. JSON per a la web ---------------------------------------------------------------
partits_js <- c(unname(PARTITS), "Participació")
for (i in seq_along(js_vars)) {
  r <- res[variable == js_vars[[i]]$id]
  js_vars[[i]]$series <- lapply(c(vot = "vot", canvi = "canvi"), function(t)
    setNames(lapply(partits_js, function(p) r[tipus == t & partit == p][order(quintil),
      .(v = round(valor, 2), lo = round(lo, 2), hi = round(hi, 2))]), partits_js))
}
js <- list(
  font = "INE, Atlas de Distribución de Renta de los Hogares 2024; resultats: SEA (2023) i elDiario.es (29-N, provisional).",
  unitats = nrow(D), bootstrap = B, partits = partits_js,
  total = list(vot = as.list(setNames(round(total$vot, 2), partits_js)),
               canvi = as.list(setNames(round(total$canvi, 2), partits_js))),
  variables = js_vars
)
desa <- function(f) write_json(js, f, auto_unbox = TRUE, dataframe = "values", digits = NA)
desa(file.path(dir_sort, "perfils.json"))
if (length(args) < 2) {
  dir_web <- file.path(script_dir, "..", "..", "eleccions", "dades")
  dir.create(dir_web, recursive = TRUE, showWarnings = FALSE)
  desa(file.path(dir_web, "perfils.json"))
}
cat("\nFet:", normalizePath(dir_sort), "\n")
