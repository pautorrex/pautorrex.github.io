# 02_generals_2026_eldiario.R
# Resultats PROVISIONALS de les generals del 29-N 2026 a les Illes Balears, per municipi.
#
# Font: API de resultats d'elDiario.es (la mateixa que fa servir el seu mapa
#       municipi a municipi). Escrutini provisional de la nit electoral, no l'oficial.
#       Quan l'Interior publiqui els resultats definitius per mesa, cal substituir-los.
#
#   https://elecciones-api.eldiario.es/data/<AAMM>/congreso_municipios_0499.json?compressed=1
#   https://elecciones-api.eldiario.es/data/<AAMM>/congreso_partidos.json?compressed=1
#   (0499 = comunitat 04, Illes Balears; AAMM = 2611 per al 29-N, 2307 per a juliol 2023)
#
# Ús:  Rscript 02_generals_2026_eldiario.R [carpeta_brutes] [carpeta_netes]
#
# Sortides (a carpeta_netes):
#   generals_2026_municipis.csv  format llarg, mateixes columnes que generals_seccions.csv
#                                (sense cod_seccio): una fila per municipi x candidatura
#   validacio_2023_eldiario_sea.csv  2023 segons elDiario vs. SEA agregat a municipi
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
