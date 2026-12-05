#!/usr/bin/env python3
# aplauso.py — Detecta aplausos con el módulo micrófono (KY-037/038) y publica
# "aplauso" por MQTT en "robot/aplauso".
#
# Cableado: +  -> pin 17 (3,3 V)   G -> pin 39 (GND)   DO -> pin 37 (GPIO26)
# El DO está en alto en silencio y baja en pulsos de ~1 ms con cada sonido fuerte.
# Un aplauso produce una ráfaga de varios pulsos en pocos ms; un ruido suelto, uno solo.

import lgpio
import subprocess
import threading
import time

PIN = 26
TOPIC = "robot/aplauso"
FIN_RAFAGA_S = 0.1   # silencio que cierra una ráfaga
MIN_PULSOS = 3       # pulsos por ráfaga para contar como aplauso (subir = menos sensible)
ESPERA_S = 1.5       # ignora todo después de un aplauso (eco, segundo aplauso)

lock = threading.Lock()
rafaga = {"inicio": None, "ultimo": 0.0, "pulsos": 0}


def flanco(chip, gpio, level, tick):
    if level != 0:  # solo los flancos de bajada (inicio de cada pulso)
        return
    ahora = time.monotonic()
    with lock:
        if rafaga["inicio"] is None:
            rafaga["inicio"] = ahora
        rafaga["ultimo"] = ahora
        rafaga["pulsos"] += 1


h = lgpio.gpiochip_open(0)
lgpio.gpio_claim_alert(h, PIN, lgpio.FALLING_EDGE)
cb = lgpio.callback(h, PIN, lgpio.FALLING_EDGE, flanco)
print(f"Escuchando aplausos en GPIO{PIN} (mín. {MIN_PULSOS} pulsos), publicando en {TOPIC}", flush=True)

ignorar_hasta = 0.0
while True:
    time.sleep(0.02)
    ahora = time.monotonic()
    with lock:
        if rafaga["inicio"] is None or ahora - rafaga["ultimo"] < FIN_RAFAGA_S:
            continue
        pulsos, inicio = rafaga["pulsos"], rafaga["inicio"]
        rafaga.update(inicio=None, pulsos=0)
    if inicio < ignorar_hasta:
        continue
    if pulsos >= MIN_PULSOS:
        ignorar_hasta = ahora + ESPERA_S
        print(f"aplauso ({pulsos} pulsos)", flush=True)
        subprocess.run(["mosquitto_pub", "-h", "localhost", "-t", TOPIC, "-m", str(pulsos)], check=False)
    else:
        print(f"ruido ignorado ({pulsos} pulsos)", flush=True)
