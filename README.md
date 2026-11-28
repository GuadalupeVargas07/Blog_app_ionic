# 📖 Blog App Ionic

Una aplicación móvil para llevar tu diario personal de forma sencilla y visual. Escribe sobre tu día, guarda tus pensamientos y acompaña cada entrada con fotos que capturen esos momentos que quieres recordar.

## ✨ Características

- 📝 Crea y edita entradas de blog/diario personal
- 📸 Sube fotos para acompañar tus escritos
- 📍 Agrega la ubicación actual a tus fotos y consulta sus coordenadas en un mapa
- 🌐 Guarda entradas de diario sin conexión y sincronízalas al reconectarte
- 🔋 Adapta la creación de publicaciones según el nivel de batería
- 🔐 Sistema de inicio de sesión
- 📱 Aplicación multiplataforma (Android / iOS) construida con Ionic

Las reglas de contexto, el diagrama y los escenarios de prueba están documentados en [docs/contextual-rules.md](./docs/contextual-rules.md).

### Permisos de geolocalización

La ubicación se solicita únicamente cuando se pulsa **Agregar ubicación**. En Android, el manifiesto debe incluir `ACCESS_COARSE_LOCATION` y `ACCESS_FINE_LOCATION`. En iOS, agrega `NSLocationWhenInUseUsageDescription` y `NSLocationAlwaysAndWhenInUseUsageDescription` a `Info.plist`. En web, el navegador solicita permiso y requiere un contexto seguro (HTTPS o `localhost`).

## 🛠️ Tecnologías

- Ionic Framework
- Angular
- Capacitor (para funcionalidades nativas)


## 📌 Estado del proyecto

En desarrollo 🚧
