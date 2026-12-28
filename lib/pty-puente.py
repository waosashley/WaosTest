# Ejecuta un programa dentro de una terminal (pty). Uso: pty-puente.py <columnas> <filas> <programa> [argumentos]
# Salida: lo que escribe el programa. Entrada: tramas de 1 byte de tipo + 4 de longitud + datos.
# Tipo 0: teclas. Tipo 1: tamaño nuevo (columnas y filas, 2 bytes cada una). Al cerrarse la entrada, termina.
import fcntl, os, pty, select, struct, sys, termios


def tamano(fd, columnas, filas):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', filas, columnas, 0, 0))


columnas, filas, orden = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
pid, fd = pty.fork()
if pid == 0:
    tamano(0, columnas, filas)
    os.execvp(orden[0], orden)
os.set_blocking(fd, False)

entrada, teclas = b'', b''
while True:
    leer, escribir, _ = select.select([0, fd], [fd] if teclas else [], [])
    if 0 in leer:
        trozo = os.read(0, 65536)
        if not trozo:
            break
        entrada += trozo
        while len(entrada) >= 5:
            tipo, largo = struct.unpack('>BI', entrada[:5])
            if len(entrada) < 5 + largo:
                break
            datos, entrada = entrada[5:5 + largo], entrada[5 + largo:]
            if tipo == 0:
                teclas += datos
            elif tipo == 1:
                tamano(fd, *struct.unpack('>HH', datos))
    if fd in escribir:
        try:
            teclas = teclas[os.write(fd, teclas):]
        except BlockingIOError:
            pass
    if fd in leer:
        try:
            salida = os.read(fd, 65536)
        except BlockingIOError:
            continue
        except OSError:  # el programa terminó
            break
        if not salida:
            break
        while salida:
            salida = salida[os.write(1, salida):]
