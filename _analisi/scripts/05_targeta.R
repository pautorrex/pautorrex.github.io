# 05_targeta.R
# Imatge de previsualització per a xarxes socials (Open Graph / Twitter Card), 1200x630.
# Títol de la pàgina i un sankey simplificat amb els fluxos grans.
#
# Ús:  Rscript 05_targeta.R [fitxer_sortida]
#      Per defecte: eleccions/targeta.png (la que enllaça el <meta property="og:image">)

suppressPackageStartupMessages({
  library(jsonlite)
  library(ragg)
})

args <- commandArgs(trailingOnly = TRUE)
script_dir <- tryCatch(dirname(normalizePath(sub("^--file=", "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
arrel <- file.path(script_dir, "..", "..")
sortida <- if (length(args) >= 1) args[1] else file.path(arrel, "eleccions", "targeta.png")

d <- fromJSON(file.path(arrel, "eleccions", "dades", "fluxos_2023_2026.json"))
f <- as.data.frame(d$fluxos, stringsAsFactors = FALSE)
names(f) <- unlist(d$camps_fluxos)
f$vots <- as.numeric(f$vots)

COLOR <- c("PP" = "#1A5FA8", "PSOE" = "#B8192F", "Vox" = "#7DBE3C", "Sumar" = "#D873B8",
           "Ara Més Front Ampli" = "#D873B8", "SALF" = "#A87A0C", "Abstenció" = "#5E6672")
ORIG <- c("PP", "PSOE", "Vox", "Sumar", "Abstenció")
DEST <- c("PP", "PSOE", "Vox", "Ara Més Front Ampli", "SALF", "Abstenció")
f <- f[f$origen %in% ORIG & f$desti %in% DEST & f$vots >= 3000, ]

W <- 1200; H <- 630
agg_png(sortida, width = W, height = H, units = "px", background = "#faf9f6")
par(mar = c(0, 0, 0, 0))
plot.new(); plot.window(xlim = c(0, W), ylim = c(H, 0), xaxs = "i", yaxs = "i")

# barra superior, com la del blog
rect(0, 0, W, 64, col = "#2d2016", border = NA)
text(56, 33, "Pau Torres · ", adj = c(0, 0.5), col = "white", cex = 1.9, family = "Georgia")
text(56 + strwidth("Pau Torres · ", cex = 1.9, family = "Georgia"), 33, "Blog",
     adj = c(0, 0.5), col = "#d97706", cex = 1.9, family = "Georgia", font = 3)

# text
text(56, 140, "ELECCIONS GENERALS · ILLES BALEARS", adj = c(0, 0.5), col = "#b45309",
     cex = 1.45, family = "Arial", font = 2)
text(56, 230, "D'on ve el vot", adj = c(0, 0.5), col = "#2d2016", cex = 5.2, family = "Georgia", font = 2)
text(56, 315, "del 29-N?", adj = c(0, 0.5), col = "#2d2016", cex = 5.2, family = "Georgia", font = 2)
sub <- c("Transferències de vot entre 2023 i 2026,", "estimades a partir de 662 seccions censals,",
         "i com vota cada tipus de barri.")
for (i in seq_along(sub)) text(56, 400 + (i - 1) * 40, sub[i], adj = c(0, 0.5), col = "#555555",
                               cex = 1.75, family = "Arial")
text(56, 572, "pautorres.cat/eleccions", adj = c(0, 0.5), col = "#b45309", cex = 1.6,
     family = "Arial", font = 2)

# sankey simplificat
x0 <- 740; x1 <- 1065; nw <- 14; top <- 110; bot <- 590; gap <- 10
vo <- tapply(f$vots, factor(f$origen, ORIG), sum); vo <- vo[!is.na(vo)]
vd <- tapply(f$vots, factor(f$desti, DEST), sum); vd <- vd[!is.na(vd)]
k <- (bot - top - gap * (max(length(vo), length(vd)) - 1)) / sum(f$vots)
pos <- function(v) {
  alt <- sum(v) * k + gap * (length(v) - 1); y <- top + (bot - top - alt) / 2
  out <- list(); for (n in names(v)) { out[[n]] <- c(y = y, h = v[[n]] * k); y <- y + v[[n]] * k + gap }
  out
}
NO <- pos(vo); ND <- pos(vd)
oo <- setNames(rep(0, length(NO)), names(NO)); od <- setNames(rep(0, length(ND)), names(ND))
f <- f[order(match(f$origen, ORIG), match(f$desti, DEST)), ]
f$y0 <- NA; for (i in seq_len(nrow(f))) { o <- f$origen[i]; f$y0[i] <- NO[[o]]["y"] + oo[o]; oo[o] <- oo[o] + f$vots[i] * k }
g <- order(match(f$desti, DEST), match(f$origen, ORIG))
f$y1 <- NA; for (i in g) { de <- f$desti[i]; f$y1[i] <- ND[[de]]["y"] + od[de]; od[de] <- od[de] + f$vots[i] * k }

t <- seq(0, 1, length.out = 60)
bz <- function(a, b) (1 - t)^3 * a + 3 * (1 - t)^2 * t * a + 3 * (1 - t) * t^2 * b + t^3 * b
xs <- (1 - t)^3 * (x0 + nw) + 3 * (1 - t)^2 * t * ((x0 + x1 + nw) / 2) +
      3 * (1 - t) * t^2 * ((x0 + x1 + nw) / 2) + t^3 * x1
for (i in seq_len(nrow(f))) {
  h <- f$vots[i] * k
  polygon(c(xs, rev(xs)), c(bz(f$y0[i], f$y1[i]), rev(bz(f$y0[i] + h, f$y1[i] + h))),
          col = adjustcolor(COLOR[[f$origen[i]]], 0.45), border = NA)
}
for (n in names(NO)) rect(x0, NO[[n]]["y"], x0 + nw, NO[[n]]["y"] + NO[[n]]["h"], col = COLOR[[n]], border = NA)
for (n in names(ND)) rect(x1, ND[[n]]["y"], x1 + nw, ND[[n]]["y"] + ND[[n]]["h"], col = COLOR[[n]], border = NA)
text(x0 + nw / 2, 92, "2023", col = "#2d2016", cex = 1.4, family = "Arial", font = 2)
text(x1 + nw / 2, 92, "29-N", col = "#2d2016", cex = 1.4, family = "Arial", font = 2)
etiqueta <- c("Ara Més Front Ampli" = "AMFA")
for (n in names(NO)) text(x0 - 10, NO[[n]]["y"] + NO[[n]]["h"] / 2, n, adj = c(1, 0.5),
                          col = "#222222", cex = 1.4, family = "Arial", font = 2)
for (n in names(ND)) text(x1 + nw + 10, ND[[n]]["y"] + ND[[n]]["h"] / 2,
                          if (n %in% names(etiqueta)) etiqueta[[n]] else n, adj = c(0, 0.5),
                          col = "#222222", cex = 1.4, family = "Arial", font = 2)
invisible(dev.off())
cat("Fet:", normalizePath(sortida), "\n")
