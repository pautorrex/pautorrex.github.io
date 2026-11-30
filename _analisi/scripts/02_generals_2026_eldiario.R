# 02_generals_2026_eldiario.R
# Resultats PROVISIONALS de les generals del 29-N 2026 a les Illes Balears,
# per secció censal i per municipi.
#
# Font: API de resultats d'elDiario.es (la mateixa que fa servir el seu mapa
#       municipi a municipi). Escrutini provisional de la nit electoral, no l'oficial.
#       Quan l'Interior publiqui els resultats definitius per mesa, cal substituir-los.
#
#   https://elecciones-api.eldiario.es/data/<AAMM>/congreso_municipios_0499.json?compressed=1
#   https://elecciones-api.eldiario.es/data/<AAMM>/congreso_partidos.json?compressed=1
#   (0499 = comunitat 04, Illes Balears; AAMM = 2611 per al 29-N, 2307 per a juliol 2023)
#   https://datos.eldiario.es/elecciones/generales/2611/noche/datos/censales/datos-censales-generales-2611.csv
#   (per secció censal, tot l'Estat; és el que alimenta el seu mapa de seccions)
#
# Ús:  Rscript 02_generals_2026_eldiario.R [carpeta_brutes] [carpeta_netes]
#
# Sortides (a carpeta_netes):
#   generals_2026_seccions.csv   format llarg, mateixes columnes que generals_seccions.csv
#                                (municipi buit): una fila per secció x candidatura
#   generals_2026_municipis.csv  el mateix, per municipi (sense cod_seccio)
#   validacio_2023_eldiario_sea.csv  2023 segons elDiario vs. SEA agregat a municipi
#
# Comprovacions: la suma de seccions ha de coincidir amb el total municipal, i el
# CSV de seccions de 2023 coincideix secció per secció amb l'SEA (votants).
# El 2026 hi ha 686 seccions (17 de noves i 1 que desapareix respecte a 2023).
#
# Les codificacions de partit d'elDiario canvien a cada elecció: per això es desa la sigla.

suppressPackageStartupMessages({
  library(jsonlite)
  library(data.table)
})

args <- commandArgs(trailingOnly = TRUE)
script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
dir_brutes <- if (length(args) >= 1) args[1] else file.path(script_dir, "..", "dades", "brutes", "eldiario")
dir_netes  <- if (length(args) >= 2) args[2] else file.path(script_dir, "..", "dades", "netes")
dir.create(dir_brutes, recursive = TRUE, showWarnings = FALSE)
dir.create(dir_netes,  recursive = TRUE, showWarnings = FALSE)

api <- "https://elecciones-api.eldiario.es/data"

baixa <- function(aamm, quin, desti, refresca = FALSE) {
  if (!refresca && file.exists(desti)) return(desti)
  url <- if (quin == "mun")
    sprintf("%s/%s/congreso_municipios_0499.json?distritos=1&compressed=1", api, aamm) else
    sprintf("%s/%s/congreso_partidos.json?compressed=1", api, aamm)
  download.file(url, desti, mode = "wb", quiet = TRUE)
  desti
}

llegeix <- function(aamm, eleccio, data, refresca = FALSE) {
  m <- fromJSON(baixa(aamm, "mun", file.path(dir_brutes, sprintf("mun_%s.json", aamm)), refresca))
  p <- fromJSON(baixa(aamm, "par", file.path(dir_brutes, sprintf("partits_%s.json", aamm)), refresca))
  m <- m[grepl("^07\\d{3}$", names(m))]
  rbindlist(lapply(names(m), function(cm) {
    x <- m[[cm]]
    v <- if (length(x$v)) data.table(codi = names(x$v),
                                     vots = vapply(x$v, function(y) as.integer(y$v), 1L)) else
      data.table(codi = character(), vots = integer())
    v[, sigles := vapply(codi, function(c) if (is.null(p[[c]])) c else p[[c]]$sigla, "")]
    cand <- sum(v$vots)
    # comprovació interna: votants = candidatures + blancs + nuls
    stopifnot(x$i$ok == cand + x$i$bl + x$i$nl, x$i$censo - x$i$abst == x$i$ok)
    rbind(
      v[, .(sigles, vots)],
      data.table(sigles = c("BLANC", "NUL", "ABSTENCIO"),
                 vots = as.integer(c(x$i$bl, x$i$nl, x$i$abst)))
    )[, `:=`(eleccio = eleccio, data = data, cod_mun = cm,
             cens = as.integer(x$i$censo), escrutat_pct = x$i$escrutado / 100)]
  }))
}

g26 <- llegeix("2611", "G2026", "2026-11-29", refresca = TRUE)
setcolorder(g26, c("eleccio", "data", "cod_mun", "cens", "sigles", "vots", "escrutat_pct"))
setorder(g26, cod_mun, -vots)
fwrite(g26, file.path(dir_netes, "generals_2026_municipis.csv"))

# --- Per secció censal -----------------------------------------------------------------
llegeix_seccions <- function(aamm, eleccio, data, refresca = FALSE) {
  desti <- file.path(dir_brutes, sprintf("censales_%s.csv", aamm))
  if (refresca || !file.exists(desti))
    download.file(sprintf(
      "https://datos.eldiario.es/elecciones/generales/2611/noche/datos/censales/datos-censales-generales-%s.csv",
      aamm), desti, mode = "wb", quiet = TRUE)
  p <- fromJSON(file.path(dir_brutes, sprintf("partits_%s.json", aamm)))
  x <- fread(desti, sep = ";", colClasses = "character")[substr(cusec, 1, 2) == "07"]
  num <- setdiff(names(x), "cusec")
  x[, (num) := lapply(.SD, function(v) { v <- as.integer(v); v[is.na(v)] <- 0L; v }), .SDcols = num]
  pc <- setdiff(num, c("censo", "votantes", "blanco", "nulos"))
  ll <- melt(x[, c("cusec", pc), with = FALSE], id.vars = "cusec",
             variable.name = "codi", value.name = "vots", variable.factor = FALSE)
  pres <- ll[, .(t = sum(vots)), by = codi][t > 0, codi]
  ll <- ll[codi %in% pres]
  ll[, sigles := vapply(codi, function(c) if (is.null(p[[c]])) c else p[[c]]$sigla, "")]
  cand <- ll[, .(cand = sum(vots)), by = cusec]
  x <- merge(x, cand, by = "cusec")
  stopifnot(all(x$votantes == x$cand + x$blanco + x$nulos))
  ext <- rbind(x[, .(cusec, sigles = "BLANC", vots = blanco)],
               x[, .(cusec, sigles = "NUL", vots = nulos)],
               x[, .(cusec, sigles = "ABSTENCIO", vots = censo - votantes)])
  r <- merge(x[, .(cusec, cens = censo)], rbind(ll[, .(cusec, sigles, vots)], ext), by = "cusec")
  r[, .(eleccio = eleccio, data = data, cod_seccio = cusec, cod_mun = substr(cusec, 1, 5),
        municipi = NA_character_, cens, sigles, vots)]
}

s26 <- llegeix_seccions("2611", "G2026", "2026-11-29", refresca = TRUE)
setorder(s26, cod_seccio, -vots)
# han de coincidir amb el fitxer municipal
cmp <- merge(s26[, .(s = sum(vots)), by = .(cod_mun, sigles)],
             g26[, .(m = sum(vots)), by = .(cod_mun, sigles)], by = c("cod_mun", "sigles"), all = TRUE)
if (cmp[is.na(s) | is.na(m) | s != m, .N] > 0) {
  warning("Seccions i municipis no quadren a ", cmp[is.na(s) | is.na(m) | s != m, .N], " files")
  print(cmp[is.na(s) | is.na(m) | s != m])
}
fwrite(s26, file.path(dir_netes, "generals_2026_seccions.csv"))
cat(sprintf("Seccions 2026: %d\n", uniqueN(s26$cod_seccio)))

cat("29-N 2026, Illes Balears (provisional)\n")
cat(sprintf("  municipis: %d   escrutat mínim: %.2f%%\n", uniqueN(g26$cod_mun), min(g26$escrutat_pct)))
print(g26[, .(vots = sum(vots)), by = sigles][order(-vots)])

# --- Validació: 2023 segons elDiario vs. SEA (si ja s'ha executat 01) -----------------
f_sea <- file.path(dir_netes, "generals_seccions.csv")
if (file.exists(f_sea)) {
  e23 <- llegeix("2307", "G2023", "2023-07-23")
  sea <- fread(f_sea, colClasses = list(character = c("cod_seccio", "cod_mun")))[eleccio == "G2023"]
  sea_m <- sea[, .(vots_sea = sum(vots)), by = .(cod_mun, sigles = toupper(sigles))]
  e23_m <- e23[, .(vots_eldiario = sum(vots)), by = .(cod_mun, sigles = toupper(sigles))]
  val <- merge(sea_m, e23_m, by = c("cod_mun", "sigles"), all = TRUE)
  val[, dif := vots_eldiario - vots_sea]
  fwrite(val, file.path(dir_netes, "validacio_2023_eldiario_sea.csv"))
  cat("\nValidació 2023 (elDiario - SEA), totals per sigla:\n")
  print(val[, .(sea = sum(vots_sea, na.rm = TRUE), eldiario = sum(vots_eldiario, na.rm = TRUE),
                municipis_amb_dif = sum(dif != 0, na.rm = TRUE)), by = sigles][order(-sea)])
}
