# Reglas de contexto para publicaciones

## Variables de contexto

- `isConnected`: conectividad reportada por Capacitor Network.
- `batteryLevel`: nivel de batería de `0` a `1`, obtenido con Capacitor Device en móvil.
  En navegadores se consulta Battery Status API cuando está disponible. Si no puede
  medirse, se aplica el modo ahorro por seguridad.
- `estabaSinConexion`: indica si la aplicación observó una desconexión antes de recuperar red.

## Reglas y diagrama

1. Sin conexión, una entrada nueva de diario se guarda en Preferences como borrador pendiente; no se llama a Axios. Las demás publicaciones y ediciones remotas se detienen.
2. Al recuperar conexión después de estar sin red, se consulta la batería y se presenta una recomendación para sincronizar borradores o crear contenido.
3. Con batería `>= 20%`, se permite el flujo multimedia. Con batería `< 20%` (o nivel desconocido), cámara y selección/subida de fotos quedan bloqueadas; se permite diario o ánimo.

```mermaid
flowchart TD
    A[Iniciar o cambiar conectividad] --> B{¿Hay conexión?}
    B -- No --> C[Deshabilitar escrituras HTTP]
    C --> D{¿Nueva entrada de diario?}
    D -- Sí --> E[Guardar en Preferences como pendiente]
    D -- No --> F[Informar que requiere conexión]
    B -- Sí --> G{¿Estaba sin conexión?}
    G -- No --> H[Continuar flujo normal]
    G -- Sí --> I[Consultar batería y mostrar recomendación]
    I --> J{¿Batería >= 20%?}
    J -- Sí --> K[Permitir diario, ánimo y fotos]
    J -- No --> L[Modo ahorro: diario o ánimo, sin fotos]
    I --> M[Ofrecer sincronización de borradores]
```

## Escenarios de prueba

La evidencia automatizada está en `src/app/hm/hm.page.spec.ts`:

| Escenario | Resultado esperado | Prueba |
|---|---|---|
| Publicar un diario sin conexión | Se guarda un borrador local pendiente y `addDiary` no se llama | `stores a valid diary entry locally without calling the API while offline` |
| Batería de 19% y luego 20% | A 19% se bloquea Foto; al 20% se habilita | `blocks photo access below 20 percent and allows it at the 20 percent threshold` |
| Reconexión tras estar desconectado | Se abre la recomendación de reconexión | `shows the recommendation modal only when connection returns after being offline` |
| Sincronización aceptada por el servidor | Se elimina el borrador local solo después de publicar correctamente | `removes a local draft only after the server accepts it` |

Ejecutar los escenarios con:

```powershell
npm test -- --watch=false --browsers=ChromeHeadless --include=src/app/hm/hm.page.spec.ts
```

## Apoyo de IA

La IA ayudó a convertir los requisitos en variables observables y transiciones concretas,
incluida la regla de frontera del 20%. También propuso separar el guardado local de la
sincronización y definir casos de prueba para desconexión, batería baja y reconexión.
La integración se contrastó con los servicios y formularios existentes del proyecto; las
pruebas automatizadas verifican los comportamientos anteriores.
