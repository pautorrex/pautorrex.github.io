# 01_generals_seccions.R
# Resultats de les eleccions generals (Congrés) a les Illes Balears per secció censal.
#
# Font: Spanish Electoral Archive (SEA), Pavía, Aybar i Pérez,
#       doi:10.7910/DVN/0GPRYW (Harvard Dataverse), llicència CC-BY 4.0.
#       Resultats oficials per mesa, agregats per secció pels autors.
#
# Ús:  Rscript 01_generals_seccions.R [carpeta_brutes] [carpeta_netes]
#      Per defecte: ../dades/brutes/sea i ../dades/netes (relatiu a aquest script).
#
# Sortides (a carpeta_netes):
#   generals_seccions.csv  format llarg: una fila per secció x elecció x candidatura
#   generals_resum.csv     totals per elecció, per comprovar
#
# Notes:
#   - S'exclou el CERA (residents a l'estranger, municipi 999), com fa l'anàlisi de referència.
#   - Tot es llegeix com a text: readxl endevina el tipus amb les primeres files
#     (d'altres províncies) i convertia en NA els vots de partits només balears.

suppressPackageStartupMessages({
  library(readxl)
  library(data.table)
})

args <- commandArgs(trailingOnly = TRUE)
script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
dir_brutes <- if (length(args) >= 1) args[1] else file.path(script_dir, "..", "dades", "brutes", "sea")
dir_netes  <- if (length(args) >= 2) args[2] else file.path(script_dir, "..", "dades", "netes")
dir.create(dir_brutes, recursive = TRUE, showWarnings = FALSE)
dir.create(dir_netes,  recursive = TRUE, showWarnings = FALSE)

# id de fitxer a Dataverse (versió 5.0 del dataset)
fitxers <- data.table(
  eleccio = c("G2016", "G2019A", "G2019N", "G2023"),
  data    = c("2016-06-26", "2019-04-28", "2019-11-10", "2023-07-23"),
  nom     = c("G2016_mesas.xlsx", "G2019abril_mesas.xlsx",
              "G2019noviembre_mesas.xlsx", "G2023julio_mesas.xlsx"),
  id      = c(4984837, 4984838, 4984833, 8087478)
)

descarrega <- function(id, desti) {
  if (file.exists(desti) && file.size(desti) > 1e6) return(invisible(desti))
  url <- sprintf("https://dataverse.harvard.edu/api/access/datafile/%d?format=original", id)
  message("Descarregant ", basename(desti))
  download.file(url, desti, mode = "wb", quiet = TRUE)
  invisible(desti)
}

norm <- function(x) toupper(gsub("[._]", "", x))

llegeix_balears <- function(f) {
  x <- as.data.table(read_excel(f, sheet = "SECCIONES", col_types = "text"))
  x <- x[COD.PROV == "07" & COD.MUN != "999"]
  n <- norm(names(x))
  col <- function(k) names(x)[match(k, n)]
  i_cand <- match("VOTOSCANDIDATURAS", n)
  partits <- names(x)[(i_cand + 1):ncol(x)]
  base <- data.table(
    cod_seccio = paste0("07", x$COD.MUN, x$DISTRITO, x$SECCION),   # CUSEC de l'INE (10 díg.)
    cod_mun    = paste0("07", x$COD.MUN),
    municipi   = x$MUNICIPIO,
    cens       = as.integer(x[[col("CENSO")]]),
    blancs     = as.integer(x[[col("BLANCOS")]]),
    nuls       = as.integer(x[[col("NULOS")]])
  )
  vots <- x[, ..partits][, lapply(.SD, as.integer)]
  llarg <- melt(cbind(base[, .(cod_seccio)], vots), id.vars = "cod_seccio",
                variable.name = "sigles", value.name = "vots", variable.factor = FALSE)
  llarg <- llarg[!is.na(vots)]
  # només candidatures que es presentaven a Balears (vots > 0 en el total)
  presents <- llarg[, .(t = sum(vots)), by = sigles][t > 0, sigles]
  llarg <- llarg[sigles %in% presents]
  # comprovació: suma de partits = vots a candidatures
  stopifnot(sum(llarg$vots) == sum(as.integer(x[[i_cand]])))
  list(base = base, llarg = llarg)
}

out <- list(); resum <- list()
for (k in seq_len(nrow(fitxers))) {
  f <- fitxers[k]
  r <- llegeix_balears(descarrega(f$id, file.path(dir_brutes, f$nom)))
  # blanc, nul i abstenció com a "candidatures" per a la matriu de transferències
  b <- r$base
  cand <- r$llarg[, .(v = sum(vots)), by = cod_seccio]
  b <- merge(b, cand, by = "cod_seccio")
  extra <- rbind(
    b[, .(cod_seccio, sigles = "BLANC",      vots = blancs)],
    b[, .(cod_seccio, sigles = "NUL",        vots = nuls)],
    b[, .(cod_seccio, sigles = "ABSTENCIO",  vots = cens - blancs - nuls - v)]
  )
  ll <- rbind(r$llarg, extra)
  ll <- merge(b[, .(cod_seccio, cod_mun, municipi, cens)], ll, by = "cod_seccio")
  ll[, `:=`(eleccio = f$eleccio, data = f$data)]
  out[[k]] <- ll
  resum[[k]] <- data.table(eleccio = f$eleccio, seccions = nrow(b),
                           municipis = uniqueN(b$cod_mun), cens = sum(b$cens),
                           votants = sum(b$v + b$blancs + b$nuls),
                           candidatures = sum(b$v))
}

res <- rbindlist(out)
setcolorder(res, c("eleccio", "data", "cod_seccio", "cod_mun", "municipi", "cens", "sigles", "vots"))
setorder(res, eleccio, cod_seccio, -vots)
resum <- rbindlist(resum)[, participacio := round(100 * votants / cens, 2)]

fwrite(res,   file.path(dir_netes, "generals_seccions.csv"))
fwrite(resum, file.path(dir_netes, "generals_resum.csv"))
print(resum)
message("Fet: ", normalizePath(file.path(dir_netes, "generals_seccions.csv")))
