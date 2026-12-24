import shutil
import sys
from errno import ENOSPC
from pathlib import Path
from resource import RLIMIT_AS, setrlimit
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import error as DeflateError


def preparar(origen, destino, modo, espacio):
    with ZipFile(origen) as xapk:
        archivos = [entrada for entrada in xapk.infolist() if not entrada.is_dir()]
        if any(entrada.filename.lower().endswith(".obb") for entrada in archivos):
            return 2
        apks = [entrada for entrada in archivos if entrada.filename.lower().endswith(".apk")]
        if not apks:
            return 3
        if modo == "1" and len(apks) != 1:
            return 4
        disponible = espacio - sum(apk.file_size for apk in apks)
        if disponible < 0:
            return 5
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
                if len(apks) > 1 and expandido > disponible:
                    return 5
    print(len(apks))
    return 0


if __name__ == "__main__":
    setrlimit(RLIMIT_AS, (512 << 20, 512 << 20))
    try:
        origen, destino, modo, espacio = sys.argv[1:]
        sys.exit(preparar(Path(origen), Path(destino), modo, int(espacio)))
    except (BadZipFile, DeflateError, MemoryError, NotImplementedError, RuntimeError, ValueError):
        sys.exit(3)
    except OSError as error:
        if error.errno == ENOSPC:
            sys.exit(5)
        raise
