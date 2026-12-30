"""Convierte las imágenes de un capítulo en un PDF cómodo de leer en el móvil.

Uso: python3 manga_pdf.py <salida.pdf> <título> [cabeceras.json]   (por stdin, un JSON con la lista de URLs)
cabeceras.json, si se pasa, contiene cabeceras HTTP extra para bajar las imágenes
(p. ej. {"cookie": "..."} para los proxys que exigen sesión).
Imprime {"pages": n, "errores": n}. Si no cargó ninguna imagen, pages es 0 y no crea el PDF.

Los manhwas vienen en tiras de hasta 28000 px de alto. Encogerlas para que quepan las vuelve ilegibles,
así que se unen en una sola tira y se corta en páginas del mismo ancho, por los huecos entre viñetas.
"""
import io
import json
import os
import statistics
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pymupdf
from PIL import Image

HDRS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)", "Referer": "https://manhwaweb.com/"}
PAUSA = float(os.environ.get("MANGA_PDF_PAUSA", "0"))   # segundos entre descargas (sitios delicados)
if len(sys.argv) > 3:
    try:
        with open(sys.argv[3], encoding="utf-8") as fh:
            extras = json.load(fh)
        if isinstance(extras, dict):
            HDRS.update({k: v for k, v in extras.items() if isinstance(k, str) and isinstance(v, str)})
    except Exception:
        pass
ANCHO_MIN, ANCHO_MAX = 600, 900
ANCHO_PDF = 360.0  # puntos: todas las páginas miden lo mismo de ancho y el zoom no salta
CALIDAD = 80
# Alto de las páginas, en proporción al ancho
TIRA = 1.9            # más alto que esto se considera tira, no página
MINIMO, IDEAL, MAXIMO = 0.9, 2.0, 3.0
HUECO = 8             # filas lisas seguidas para considerarlo un hueco entre viñetas
TOLERANCIA = 12       # variación de gris que se admite en una fila lisa (ruido del JPEG)


def bajar(url):
    # file:// o ruta local: el nodo ya bajó la imagen (pacing anti-bloqueo hecho allí)
    if url.startswith("file://"):
        try:
            with open(urllib.request.url2pathname(urllib.parse.urlparse(url).path), "rb") as f:
                return f.read()
        except Exception:
            return b""
    if not url.startswith(("https://", "http://")):
        try:
            with open(url, "rb") as f:
                return f.read()
        except Exception:
            return b""
    for _ in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HDRS), timeout=25) as r:
                return r.read()
        except Exception:
            pass
        if PAUSA:
            time.sleep(PAUSA * 3)   # bloqueo probable: esperar y reintentar
    return b""


def medidas(datos):
    try:
        with Image.open(io.BytesIO(datos)) as im:
            return im.size
    except Exception:
        return None


def abrir(datos, ancho):
    with Image.open(io.BytesIO(datos)) as im:
        im = im.convert("RGB")
    if im.width != ancho:
        im = im.resize((ancho, max(1, round(im.height * ancho / im.width))), Image.LANCZOS)
    return np.asarray(im)


def punto_de_corte(tira):
    """Fila por la que cortar la siguiente página."""
    alto, ancho = tira.shape[:2]
    minimo, ideal, maximo = (int(ancho * k) for k in (MINIMO, IDEAL, MAXIMO))
    maximo = min(maximo, alto)
    gris = tira[:maximo, ::4].mean(axis=2)
    lisas = (gris.max(axis=1) - gris.min(axis=1)) < TOLERANCIA
    # Huecos como [inicio, fin)
    bordes = np.flatnonzero(np.diff(np.concatenate(([0], lisas.astype(np.int8), [0]))))
    cortes = []
    for a, b in zip(bordes[::2], bordes[1::2]):
        a = max(a, minimo)
        if b - a >= HUECO:
            cortes.append(int(min((a + b) // 2, ideal) if a + HUECO <= ideal else (a + b) // 2))
    antes = [c for c in cortes if c <= ideal]
    if antes:
        return antes[-1]
    if cortes:
        return cortes[0]
    # Una viñeta enorme sin huecos: por el centro de la franja con menos detalle.
    # Una sola fila podría caer entre dos líneas de un bocadillo.
    desde = int(ancho * 1.4)
    detalle = np.abs(np.diff(gris[desde:ideal], axis=1)).mean(axis=1)
    franja = min(ancho // 8, len(detalle))
    return desde + int(np.convolve(detalle, np.ones(franja), "valid").argmin()) + franja // 2


def es_continua(imagenes):
    """Algunos manhwas vienen ya troceados en imágenes cortas: el dibujo sigue de una a la siguiente."""
    def bordes(datos):
        with Image.open(io.BytesIO(datos)) as im:
            im = im.convert("RGB")
            return [np.asarray(im.crop((0, y, im.width, y + 1)).resize((64, 1), Image.BOX), dtype=float)
                    for y in (0, im.height - 1)]

    siguen = cambian = 0
    previo = None
    for datos in imagenes[:17]:
        try:
            arriba, abajo = bordes(datos)
        except Exception:
            previo = None
            continue
        # Dos márgenes lisos no dicen nada
        if previo is not None and (np.ptp(previo) >= 24 or np.ptp(arriba) >= 24):
            if np.abs(previo - arriba).mean() < 12:
                siguen += 1
            else:
                cambian += 1
        previo = abajo
    return siguen > cambian


class Pdf:
    def __init__(self):
        self.doc = pymupdf.open()
        self.resto = None

    def pagina(self, pixeles):
        buf = io.BytesIO()
        Image.fromarray(pixeles).save(buf, "JPEG", quality=CALIDAD, optimize=True)
        alto = ANCHO_PDF * pixeles.shape[0] / pixeles.shape[1]
        self.doc.new_page(width=ANCHO_PDF, height=alto).insert_image((0, 0, ANCHO_PDF, alto), stream=buf.getvalue())

    def tira(self, pixeles):
        tira = pixeles if self.resto is None else np.concatenate((self.resto, pixeles))
        # Se espera a tener de sobra para poder elegir un buen corte
        while tira.shape[0] > tira.shape[1] * MAXIMO:
            corte = punto_de_corte(tira)
            self.pagina(tira[:corte])
            tira = tira[corte:]
        self.resto = tira.copy()

    def cerrar_tira(self):
        if self.resto is None:
            return
        tira, self.resto = self.resto, None
        while tira.shape[0] > tira.shape[1] * IDEAL:
            corte = punto_de_corte(tira)
            if corte >= tira.shape[0]:
                break
            self.pagina(tira[:corte])
            tira = tira[corte:]
        if tira.shape[0]:
            self.pagina(tira)


def main():
    salida, titulo = sys.argv[1], sys.argv[2]
    urls = json.load(sys.stdin)
    # pausa global entre peticiones (limita también la concurrencia efectiva)
    tumba = threading.Lock()
    def conPausa(url):
        if PAUSA:
            with tumba:
                time.sleep(PAUSA)
        return bajar(url)
    with ThreadPoolExecutor(6) as hilos:
        datos = list(hilos.map(conPausa, urls))
    tamanos = [medidas(d) for d in datos]
    buenas = [t for t in tamanos if t]
    errores = len(datos) - len(buenas)
    pdf = Pdf()
    if buenas:
        ancho = int(min(ANCHO_MAX, max(ANCHO_MIN, statistics.median(w for w, _ in buenas))))
        # Manhwa: todo es una tira continua. Manga: cada imagen es su propia página.
        es_tira = (statistics.median(h / w for w, h in buenas) > TIRA
                   or es_continua([d for d, t in zip(datos, tamanos) if t]))
        for i, tamano in enumerate(tamanos):
            if not tamano:
                continue
            try:
                pixeles = abrir(datos[i], ancho)
            except Exception:
                errores += 1
                continue
            datos[i] = None
            pdf.tira(pixeles)
            if not es_tira:
                pdf.cerrar_tira()
        pdf.cerrar_tira()
    paginas = pdf.doc.page_count
    if paginas:
        pdf.doc.set_metadata({"title": titulo, "producer": "Ashley Bot"})
        pdf.doc.save(salida, deflate=True)
    print(json.dumps({"pages": paginas, "errores": errores}))


if __name__ == "__main__":
    main()
