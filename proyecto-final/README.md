# Proyecto final: robot ROBOT-02

Auto robot controlado con Node-RED sobre una Raspberry Pi 3, con comunicación por MQTT (Mosquitto). Se maneja con un joystick de PS4, frena solo ante obstáculos (sensor ultrasónico), tiene un modo automático de esquive y cambia de modo con un aplauso. Un dashboard web muestra la distancia y el estado.

## Contenido

- `informe-final-robot-02.pdf`: informe final entregado.
- `flujo-final.json`: flujo de Node-RED (se importa desde *Menú → Importar*).
- `codigo/`: programas que corren en la Raspberry fuera de Node-RED.
  - `buzzer.js` y las melodías de `tonos/`: hacen sonar el buzzer.
  - `aplauso.py` y `aplauso.service`: detectan los aplausos con el micrófono y los publican por MQTT.
- `img/`: diagrama de arquitectura y capturas de cada grupo del flujo y del dashboard.

## Cómo se usa en la Raspberry

El flujo espera los archivos en estas rutas:

- `/home/pi/buzzer.js`
- `/home/pi/tonos/` (las melodías)
- `/home/pi/aplauso.py`, que corre como servicio con `aplauso.service`.

Además se necesitan:

- Los nodos `node-red-node-pi-gpio`, `node-red-node-pisrf` y `@flowfuse/node-red-dashboard`.
- Un broker MQTT (Mosquitto) en `localhost:1883`.
- El script de la PC que publica el estado del joystick por MQTT, que no está en el repositorio.
