# Waiting for game

Buscador de videojuegos: ficha, consolas, precios y juego en la nube. Sitio estático (HTML + CSS + JS), sin dependencias.

## Verlo en local
```bash
python3 -m http.server 8080
```
Abrir http://localhost:8080

## Trabajar desde varios equipos

### Preparar un equipo nuevo (una sola vez)
```bash
git clone https://github.com/hectorchif10/waiting-for-game.git
cd waiting-for-game
git config core.hooksPath .githooks
git config pull.ff only
git config rebase.autoStash true
```

### Cada vez que te sientes a trabajar
```bash
git pull
```
Así empiezas desde lo último que se subió desde cualquier equipo.

### Antes de subir
1. Abre la página y valida el cambio.
2. Haz commit con un mensaje claro en español.
3. Sube con `git push`.

El hook `.githooks/pre-push` revisa GitHub antes de cada push. Si otro equipo subió algo que este equipo no tiene, cancela la subida, incluso con `--force`, y muestra qué cambios faltan. Entonces:
```bash
git pull --rebase
```
Vuelve a validar la página con todo junto y repite el push.
