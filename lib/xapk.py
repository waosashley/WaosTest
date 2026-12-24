import shutil
import sys
from pathlib import Path
from resource import RLIMIT_AS, setrlimit
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import error as DeflateError


def preparar(origen, destino):
    with ZipFile(origen) as xapk:
        archivos = [entrada for entrada in xapk.infolist() if not entrada.is_dir()]
        if any(entrada.filename.lower().endswith(".obb") for entrada in archivos):
            return 2
        apks = [entrada for entrada in archivos if entrada.filename.lower().endswith(".apk")]
        if not 1 <= len(apks) <= 128 or sum(apk.file_size for apk in apks) > (300 << 20):
            return 3
        destino.mkdir()
        expandido = 0
        for indice, apk in enumerate(apks):
            ruta = destino / f"{indice}.apk"
            with xapk.open(apk) as entrada, ruta.open("wb") as salida:
                shutil.copyfileobj(entrada, salida)
            with ZipFile(ruta) as interno:
                entradas = interno.infolist()
                manifiestos = sum(i.filename == "AndroidManifest.xml" and not i.is_dir() for i in entradas)
                if manifiestos != 1 or any(
                    i.flag_bits & 1 or i.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
                    for i in entradas
                ):
                    return 3
                expandido += sum(i.file_size for i in entradas)
                if expandido > (1024 << 20):
                    return 3
    print(len(apks))
    return 0


if __name__ == "__main__":
    setrlimit(RLIMIT_AS, (512 << 20, 512 << 20))
    try:
        sys.exit(preparar(Path(sys.argv[1]), Path(sys.argv[2])))
    except (BadZipFile, DeflateError, MemoryError, NotImplementedError, RuntimeError, ValueError):
        sys.exit(3)
