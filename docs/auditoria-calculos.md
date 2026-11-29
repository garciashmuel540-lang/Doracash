# Auditoría de cálculos de Doracash PWA

Revisión de origen `27d5dbd764ee42a5eeb4caf1a8a2413c55b721bc`. Las líneas de la tabla corresponden a esa revisión. Los ejemplos usan datos ficticios y montos en córdobas.

## Diagnóstico

| Archivo y línea de origen | Error | Ejemplo numérico | Impacto | Severidad |
|---|---|---|---|---|
| `src/lib/finance.ts:124`, `src/lib/daily.ts:30`, `src/components/ui.tsx:118` | Tres reglas de entrada y redondeo, precisión de milésimas y sumas decimales. | Pegar `1,234` en un campo de presupuesto podía dejar 1.234 y en conciliación significar 1,234. | Ingresos y comparaciones incompatibles. | Alta |
| `src/lib/store.ts:636`, `src/lib/finance.ts:660`, `src/lib/cloud-finance.ts:67` | Se aceptaban números como texto y nulos sin convertirlos. Un segundo lector descartaba campos financieros. | Un saldo `"100"` más 20 podía acabar en `"10020"`. | Respaldo o hidratación con saldos incorrectos. | Alta |
| `src/lib/finance.ts:318`, `src/lib/daily.ts:230`, `src/lib/store.ts:588` | Calendario y cierre partían del saldo contable incluso después del primer conteo. | Ingreso 1,000, conteo 800 y vencimiento 100. El calendario proyectaba 900 frente a los 700 disponibles después de pagar. | Riesgo de gastar o trasladar más de lo disponible. | Alta |
| `src/lib/store.ts:612`, `src/lib/daily.ts:77` | El arrastre entraba íntegramente a cuenta. | Trasladar 800 compuestos por 200 en efectivo y 600 en cuenta dejaba 0 y 800. | Los saldos por origen no cuadraban al abrir la nueva quincena. | Alta |
| `src/lib/store.ts:160`, `src/components/quincena-panel.tsx:429` | Los cambios de presupuesto podían recortar pagos reales o confirmar un total imposible. | Con 80 abonados, reducir el rubro a 50 devolvía 30 sin movimiento. | Historial y dinero disponible divergían. | Alta |
| `src/lib/store.ts:491` | Guardar el plan sumaba de nuevo el aporte completo y omitía el vínculo. | Dos guardados de 100 acreditaban 200 a la meta. | Doble conteo de ahorro y recuperación equivocada. | Alta |
| `src/routes/_app/ahorro.tsx:33`, `src/routes/_app/plan.tsx:39`, `src/routes/_app/historial.tsx:55` | Se confundían ahorro pendiente, ahorro pagado y margen libre. | Un rubro planificado de 200 y sin abonos ya aparecía en ahorro acumulado y podía desaparecer al cerrar. | Ahorro sobrestimado o perdido de vista. | Alta |
| `src/lib/store.ts:83`, `src/lib/store.ts:340`, `src/lib/finance.ts:198`, `src/routes/api/parse-expense.ts:22` | Se mezclaban UTC y día local, se reparaban fechas con 15 días fijos y se admitía registrar traslados de hoy en otra quincena. Un cierre heredado a mitad de quincena podía solapar la siguiente. | A las 20:00 del 30 de noviembre en Managua UTC ya marca diciembre. Tras un fin heredado el 28, la apertura podía volver al 16. | Periodo equivocado o solapado. | Alta |
| `src/routes/api/parse-expense.ts:31`, `src/routes/api/parse-expense.ts:63` | El intérprete clasificaba depósitos como ingresos y aceptaba datos sin validación. | Depositar 500 de efectivo propio podía interpretarse como ingreso de 500. | Clasificación errónea en la propuesta de la API. | Alta |
| `src/components/export-rubros.tsx:11`, `src/components/quincena-panel.tsx:225` | Se atribuía todo lo pagado al origen seleccionado actualmente. | Abonar 60 desde cuenta y 40 en efectivo podía mostrar 100 en efectivo. | El CSV y el desglose diferían del historial. | Media |
| `src/lib/advisor.ts:27`, `src/routes/api/chat-ia.ts:40`, `src/routes/_app/historial.tsx:38` | Distintos cálculos del reparto y de las diferencias redondeaban a unidades o milésimas. | El 10 % de 19.90 se truncaba a 1.00. | Sugerencias y comparaciones perdían centavos. | Media |
| `src/lib/finance.ts:456` | El último aporte absorbía todo el residuo del prorrateo. | Con cuatro solicitudes iguales de 0.01 y sólo 0.03, la última podía recibir los 0.03. | Una meta recibía más de lo solicitado. | Media |
| `src/lib/finance.ts:366`, `src/lib/store.ts:592` | El historial liberaba la reserva dominical al cerrar sin guardar la cifra usada en ese momento. | Un margen de 200 con 50 reservados podía pasar de 150 a 200 en historial. | Se perdía la referencia del cierre. | Media |

## Reglas aplicadas

- El módulo puro `src/lib/money.ts` concentra importes, pagos, asignaciones, saldos, conciliación, CSV y reparto. La PWA y Supabase conservan su formato de intercambio en córdobas. Las sumas, restas y distribuciones se hacen en centavos enteros. Los montos nuevos admiten hasta dos decimales. La cuota diaria y los topes sugeridos se redondean hacia abajo para preservar el disponible.
- Un retiro debita cuenta y acredita efectivo. Un depósito de billetes hace el recorrido inverso. Cada traslado conserva la suma. Un gasto rápido crea un movimiento y su rubro pagado, y se descuenta una sola vez. Una reducción de abono revierte primero los pagos más recientes en su origen correspondiente.
- El primer conteo establece la base física. Los siguientes conteos comparan lo observado con lo esperado. El margen presupuestado conserva los compromisos de la quincena. Un faltante conciliado reduce el dinero disponible para gastar y las sugerencias. Un sobrante contado requiere asignación para ampliar el presupuesto. El ahorro desde cuenta también respeta su saldo.
- El arrastre completo conserva ambos orígenes. Un arrastre parcial reparte el monto según los saldos conciliados y asigna a cuenta el centavo residual. El saldo presupuestado pendiente de un rubro con abonos se sigue difiriendo a la siguiente quincena.
- Ahorro acumulado suma los saldos de las cuentas, los abonos efectivos de rubros de ahorro y el apartado sin vínculo. Las contribuciones ya acreditadas en cuentas se cuentan una vez. El indicador de meta llega hasta el 100 % y conserva cualquier excedente real.
- El último día de la quincena está incluido. El filtro usa el inicio inclusivo y el día siguiente al cierre exclusivo. Al cerrar se guarda la reserva dominical. Para cierres antiguos sin esa cifra se conserva el comportamiento histórico.
- El lector común valida las copias locales, importadas y de Supabase antes de aplicarlas. Admite números decimales exactos en texto y formatos de fecha heredados reconocibles. Un respaldo incompatible se conserva para descargar y revisar. Ni una inversión de signo dudosa ni un subcentavo histórico se corrigen automáticamente.

## Verificación

`npm test` incluye las pruebas financieras y las generales. `npm run test:finance` ejecuta solamente la suite de finanzas. También se comprueban los tipos y el build de producción. Los casos de regresión abarcan retiro, depósito, corrección de un traslado invertido, movimientos antes y después del conteo, importación, cambio de mes y año, centavos, abono parcial, CSV por origen, cierre y doble guardado de un plan.

Las migraciones existentes de Supabase guardan una instantánea JSONB con control de revisión y proyectan los gastos para su lectura. Los cálculos de los saldos se realizan en la aplicación.

## Migración propuesta, pendiente de autorización

1. Exportar una copia íntegra del dispositivo y guardar en privado la instantánea en la nube y su número de revisión.
2. Preparar una simulación por quincena que compare efectivo, cuenta, total, pagos y metas antes y después. Mostrar cada diferencia con el movimiento que la explica. Una diferencia entre conteo y libro por sí sola no determina la operación correcta.
3. Si hay efectivo negativo, comprobar el conteo inicial y los movimientos de ambos orígenes con el comprobante correspondiente. Sólo proponer invertir un traslado si el usuario confirma el sentido. Conciliar con la misma precaución los apartados sin vínculo, los saldos de apertura sin origen y los importes con más de dos decimales.
4. Tras aprobación de las diferencias concretas, aplicar por identificador y revisión esperada. Si la revisión cambió, recalcular la simulación. Verificar los saldos finales y conservar la copia previa para reversión. Repetir el proceso sobre una revisión ya corregida debe producir cero cambios.
