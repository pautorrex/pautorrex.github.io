# 03_transferencies.R
# Matriu de transferències de vot generals juliol 2023 -> 29-N 2026, Illes Balears.
#
# Mètode: inferència ecològica per programació lineal (Pavía i Romero), paquet `lphom`.
#   - lphom:   una sola matriu per a totes les unitats.
#   - tslphom: dues etapes; ajusta una matriu a cada unitat a partir de la global
#              (és el mètode principal de l'anàlisi de referència).
#   Opció new_and_exit_voters = "raw": entrades i sortides netes del cens s'estimen
#   per unitat (fila "CENS_NOU" a l'origen, columna "SORTIDES" al destí).
#
# Unitats: seccions censals. Les seccions que existeixen tots dos anys amb el mateix
# codi i un cens semblant es fan servir tal qual; les noves, desaparegudes o amb un
# canvi de cens >15% s'ajunten, dins de cada districte, en una sola unitat.
#
# Entrades (a carpeta_netes): generals_seccions.csv (01) i generals_2026_seccions.csv (02)
#          i ../dades/partits_balears.csv
# Ús:  Rscript 03_transferencies.R [carpeta_netes] [carpeta_sortida]
#
# Sortides (a carpeta_sortida):
#   transferencies_unitats.csv        secció -> unitat d'anàlisi
#   transferencies_<metode>.csv       matriu en vots i en % de l'origen (format llarg)
#   transferencies_resum.csv          HETe (índex d'error) i nombre d'unitats per mètode
#   fluxos_2023_2026.json             fluxos de tslphom per al gràfic de la web

suppressPackageStartupMessages({
  library(data.table)
  library(lphom)
  library(jsonlite)
})

args <- commandArgs(trailingOnly = TRUE)
script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
dir_netes  <- if (length(args) >= 1) args[1] else file.path(script_dir, "..", "dades", "netes")
dir_sort   <- if (length(args) >= 2) args[2] else file.path(script_dir, "..", "dades", "resultats")
dir.create(dir_sort, recursive = TRUE, showWarnings = FALSE)

# --- 1. Dades i agrupació de partits ---------------------------------------------------
cc <- list(character = c("cod_seccio", "cod_mun"))
e1 <- fread(file.path(dir_netes, "generals_seccions.csv"), colClasses = cc, encoding = "UTF-8")[eleccio == "G2023"]
e2 <- fread(file.path(dir_netes, "generals_2026_seccions.csv"), colClasses = cc, encoding = "UTF-8")
grups <- fread(file.path(script_dir, "..", "dades", "partits_balears.csv"), encoding = "UTF-8")

agrupa <- function(d, el) {
  g <- rbind(grups[eleccio == el], grups[eleccio == "*"])
  d <- merge(d, g[, .(sigles, grup)], by = "sigles", all.x = TRUE)
  if (anyNA(d$grup)) stop("Sigles sense grup a ", el, ": ",
                          paste(unique(d[is.na(grup), sigles]), collapse = ", "))
  d[grup %in% c("BLANC", "NUL"), grup := "BLANC_NUL"]
  d
}
e1 <- agrupa(e1, "G2023")
e2 <- agrupa(e2, "G2026")

# noms per mostrar (el grup ESQUERRA té nom diferent a cada elecció)
noms1 <- c(PP = "PP", PSOE = "PSOE", VOX = "Vox", ESQUERRA = "Sumar Més", ALTRES = "Altres",
           BLANC_NUL = "Blanc i nul", ABSTENCIO = "Abstenció")
noms2 <- c(PP = "PP", PSOE = "PSOE", VOX = "Vox", ESQUERRA = "Ara Més Front Ampli", SALF = "SALF",
           ALTRES = "Altres", BLANC_NUL = "Blanc i nul", ABSTENCIO = "Abstenció")

# --- 2. Unitats comunes ----------------------------------------------------------------
cens1 <- unique(e1[, .(cod_seccio, cens1 = cens)])
cens2 <- unique(e2[, .(cod_seccio, cens2 = cens)])
s <- merge(cens1, cens2, by = "cod_seccio", all = TRUE)
s[, districte := substr(cod_seccio, 1, 7)]
# Canvi = secció nova, desapareguda o amb el cens >15% amunt o avall (el 98% de seccions
# varia entre -4% i +17%; les dividides perden ~la meitat). Dins de cada districte, les
# seccions canviades s'ajunten en una sola unitat; la resta es manté tal qual.
s[, canvi := is.na(cens1) | is.na(cens2) | abs(log(cens2 / cens1)) > log(1.15)]
s[, unitat := ifelse(canvi, paste0(districte, "CNV"), cod_seccio)]
fwrite(s, file.path(dir_sort, "transferencies_unitats.csv"))
cat(sprintf("Seccions 2023: %d | 2026: %d | seccions canviades: %d (en %d districtes) | unitats: %d\n",
            nrow(cens1), nrow(cens2), sum(s$canvi), uniqueN(s[canvi == TRUE, districte]),
            uniqueN(s$unitat)))

matriu <- function(d, ordre) {
  d <- merge(d, s[, .(cod_seccio, unitat)], by = "cod_seccio")
  w <- dcast(d, unitat ~ grup, value.var = "vots", fun.aggregate = sum, fill = 0)
  m <- as.data.frame(w[, ordre, with = FALSE]); rownames(m) <- w$unitat
  m
}
ordre1 <- names(noms1); ordre2 <- names(noms2)
X <- matriu(e1, ordre1)
Y <- matriu(e2, ordre2)
stopifnot(identical(rownames(X), rownames(Y)))
colnames(X) <- noms1[colnames(X)]; colnames(Y) <- noms2[colnames(Y)]
cat(sprintf("Cens 2023: %d | cens 2026: %d (%+.1f%%)\n", as.integer(sum(X)),
            as.integer(sum(Y)), 100 * (sum(Y) / sum(X) - 1)))

# --- 3. Estimació ----------------------------------------------------------------------
llarg <- function(vtm_vots, metode) {
  v <- as.data.table(as.table(as.matrix(vtm_vots)))
  setnames(v, c("origen", "desti", "vots"))
  v[, origen := sub("^NET_ENTRIES$", "Nous al cens", origen)]
  v[, desti  := sub("^NET_EXITS$", "Surten del cens", desti)]
  v[, pct_origen := 100 * vots / sum(vots), by = origen]
  v[, metode := metode]
  v[]
}

r_lp <- lphom(X, Y, new_and_exit_voters = "raw", verbose = FALSE)
r_ts <- tslphom(X, Y, new_and_exit_voters = "raw", verbose = FALSE)

# robustesa: la mateixa estimació amb els 67 municipis com a unitats
mun <- substr(rownames(X), 1, 5)
Xm <- rowsum(X, mun); Ym <- rowsum(Y, mun)
r_mu <- tslphom(as.data.frame(Xm), as.data.frame(Ym), new_and_exit_voters = "raw", verbose = FALSE)

res <- list(lphom = llarg(r_lp$VTM.votes, "lphom"),
            tslphom = llarg(r_ts$VTM.votes, "tslphom"),
            tslphom_municipis = llarg(r_mu$VTM.votes, "tslphom_municipis"))
for (k in names(res)) fwrite(res[[k]], file.path(dir_sort, sprintf("transferencies_%s.csv", k)))

resum <- data.table(metode = names(res), unitats = c(nrow(X), nrow(X), nrow(Xm)),
                    HETe = c(r_lp$HETe, r_ts$HETe, r_mu$HETe))
fwrite(resum, file.path(dir_sort, "transferencies_resum.csv"))

# --- 4. Resum per pantalla --------------------------------------------------------------
mostra <- function(r, titol) {
  cat("\n==", titol, "(HETe =", round(r$HETe, 2), ")\n")
  cat("% de cada origen (files) que va a cada destí (columnes):\n")
  p <- as.matrix(r$VTM.votes); p <- 100 * p / rowSums(p)
  print(round(p, 1))
  cat("Vots:\n"); print(round(as.matrix(r$VTM.votes)))
}
mostra(r_lp, "lphom")
mostra(r_ts, "tslphom")

# diferència entre mètodes (punts percentuals), per veure la sensibilitat
d <- merge(res$lphom[, .(origen, desti, lp = pct_origen)],
           res$tslphom[, .(origen, desti, ts = pct_origen)], by = c("origen", "desti"))
d <- merge(d, res$tslphom_municipis[, .(origen, desti, mu = pct_origen)], by = c("origen", "desti"))
cat("\nMàxima diferència lphom vs tslphom:", round(max(abs(d$lp - d$ts)), 1),
    "punts | seccions vs municipis (tslphom):", round(max(abs(d$ts - d$mu)), 1), "punts\n")
cat("Fluxos que canvien >= 5 punts entre alguna estimació:\n")
print(d[pmax(abs(lp - ts), abs(ts - mu)) >= 5][order(-abs(ts - mu))][,
        lapply(.SD, function(v) if (is.numeric(v)) round(v, 1) else v)])

# Per illes NO: es va provar (sumant les matrius per unitat de tslphom, o estimant cada
# illa a part) i fora de Mallorca hi ha massa poques seccions (Menorca 55, Eivissa 74,
# Formentera 6): o les illes copien la matriu de Balears o surten resultats inestables.

# --- 5. JSON per a la web ---------------------------------------------------------------
# Tots els fluxos (la web decideix quins dibuixa); també es copia a /eleccions/dades/.
f <- res$tslphom[round(vots) > 0]
js <- list(
  font = "Estimació pròpia amb lphom::tslphom (Pavía i Romero). 2023: SEA; 2026: elDiario.es (provisional).",
  HETe = round(r_ts$HETe, 2), unitats = nrow(X),
  cens_2023 = as.integer(sum(X)), cens_2026 = as.integer(sum(Y)),
  vots_2023 = as.list(colSums(X)), vots_2026 = as.list(colSums(Y)),   # resultats reals
  origen = as.list(unique(res$tslphom$origen)), desti = as.list(unique(res$tslphom$desti)),
  camps_fluxos = list("origen", "desti", "vots", "pct_origen"),          # cada flux és una llista
  fluxos = f[, .(origen, desti, vots = round(vots), pct_origen = round(pct_origen, 1))]
)
desa <- function(f) write_json(js, f, auto_unbox = TRUE, dataframe = "values", digits = NA)
desa(file.path(dir_sort, "fluxos_2023_2026.json"))
dir_web <- file.path(script_dir, "..", "..", "eleccions", "dades")
if (length(args) < 2) {   # només quan s'executa amb les carpetes per defecte del repositori
  dir.create(dir_web, recursive = TRUE, showWarnings = FALSE)
  desa(file.path(dir_web, "fluxos_2023_2026.json"))
}
cat("\nFet:", normalizePath(dir_sort), "\n")
