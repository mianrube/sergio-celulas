const NUM_PREGUNTAS = 40;
const CLAVE = "test-celula-vistas";

const $ = (id) => document.getElementById(id);

let examen = [];      // [{ pregunta, opciones: [{ texto, correcta }] }]
let corregido = false;
let fallos = [];

function barajar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Cuántas veces ha salido cada pregunta (si el navegador no deja guardar, se ignora)
function leerVistas() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || {};
  } catch {
    return {};
  }
}

function guardarVistas(vistas) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(vistas));
  } catch { /* modo privado */ }
}

// Elige preguntas de todos los temas en proporción a su tamaño,
// dando prioridad a las que han salido menos veces.
function elegirPreguntas() {
  const vistas = leerVistas();
  const total = Math.min(NUM_PREGUNTAS, BANCO.length);

  const grupos = TEMAS.map((_, t) => {
    const delTema = barajar(BANCO.filter((p) => p.t === t))
      .sort((a, b) => (vistas[a.q] || 0) - (vistas[b.q] || 0));
    const cuota = (delTema.length * total) / BANCO.length;
    return { delTema, n: Math.floor(cuota), resto: cuota % 1 };
  });

  let faltan = total - grupos.reduce((s, g) => s + g.n, 0);
  [...grupos].sort((a, b) => b.resto - a.resto).forEach((g) => {
    if (faltan > 0) { g.n++; faltan--; }
  });

  const elegidas = grupos.flatMap((g) => g.delTema.slice(0, g.n));
  elegidas.forEach((p) => { vistas[p.q] = (vistas[p.q] || 0) + 1; });
  guardarVistas(vistas);
  return elegidas;
}

function empezar(preguntas) {
  examen = barajar(preguntas).map((p) => ({
    pregunta: p,
    opciones: barajar(p.o.map((texto, i) => ({ texto, correcta: i === 0 })))
  }));
  corregido = false;
  fallos = [];
  pintarExamen();
  $("inicio").hidden = true;
  $("examen").hidden = false;
  window.scrollTo(0, 0);
}

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function pintarExamen() {
  const form = $("preguntas");
  form.innerHTML = "";

  examen.forEach((item, i) => {
    const caja = crear("fieldset", "tarjeta pregunta");
    caja.id = "p" + i;
    caja.appendChild(crear("legend", "", `${i + 1}. ${item.pregunta.q}`));
    caja.appendChild(crear("p", "tema", TEMAS[item.pregunta.t]));

    item.opciones.forEach((op, j) => {
      const label = crear("label", "opcion");
      const radio = crear("input");
      radio.type = "radio";
      radio.name = "p" + i;
      radio.value = j;
      label.append(radio, crear("span", "", `${"abcd"[j]}) ${op.texto}`));
      caja.appendChild(label);
    });

    // Aquí aparece la corrección; aria-live hace que los lectores de pantalla la anuncien
    const zona = crear("div", "correccion");
    zona.setAttribute("aria-live", "polite");
    caja.appendChild(zona);
    form.appendChild(caja);
  });

  $("resultado").hidden = true;
  $("barra").hidden = false;
  $("solo-fallos").checked = false;
  $("btn-corregir").hidden = false;
  ["btn-fallos", "btn-repetir", "btn-nuevo"].forEach((id) => { $(id).hidden = true; });
  actualizarAvance();
}

function respuesta(i) {
  const marcada = document.querySelector(`input[name="p${i}"]:checked`);
  return marcada ? Number(marcada.value) : null;
}

function contestadas() {
  return examen.filter((_, i) => respuesta(i) !== null).length;
}

function esCorrecta(i) {
  const elegida = respuesta(i);
  return elegida !== null && examen[i].opciones[elegida].correcta;
}

function actualizarAvance() {
  const n = contestadas();
  const bien = examen.filter((_, i) => esCorrecta(i)).length;
  $("contador").textContent = `Contestadas: ${n} de ${examen.length} · ✔ ${bien} · ✘ ${n - bien}`;
  $("avance").max = examen.length;
  $("avance").value = n;
}

// Corrige una pregunta: bloquea sus opciones, las colorea y muestra la explicación
function revelar(i) {
  const caja = $("p" + i);
  if (caja.classList.contains("bien") || caja.classList.contains("mal")) return;

  const { pregunta, opciones } = examen[i];
  const elegida = respuesta(i);
  const bien = esCorrecta(i);

  caja.querySelectorAll(".opcion").forEach((label, j) => {
    label.querySelector("input").disabled = true;
    if (opciones[j].correcta) label.classList.add("correcta");
    else if (j === elegida) label.classList.add("incorrecta");
  });
  caja.classList.add(bien ? "bien" : "mal");

  const aviso = bien ? "✔ ¡Correcta!"
    : elegida === null ? "✘ Sin contestar (la correcta está en verde)"
    : "✘ Incorrecta (la correcta está en verde)";
  const zona = caja.querySelector(".correccion");
  zona.append(
    crear("p", "aviso", aviso),
    crear("p", "explicacion", pregunta.expl),
    crear("p", "fuente", `📖 Repásalo en la página ${pregunta.pag} del PDF (${TEMAS[pregunta.t]}).`)
  );
}

function corregir() {
  if (corregido) return;
  const sinContestar = examen.length - contestadas();
  if (sinContestar > 0 &&
      !confirm(`Te quedan ${sinContestar} preguntas sin contestar. ¿Terminar igualmente?`)) {
    return;
  }
  corregido = true;

  let aciertos = 0;
  const porTema = {};

  examen.forEach((item, i) => {
    const bien = esCorrecta(i);
    revelar(i);

    const t = item.pregunta.t;
    porTema[t] = porTema[t] || { bien: 0, total: 0 };
    porTema[t].total++;
    if (bien) { aciertos++; porTema[t].bien++; }
    else fallos.push(item.pregunta);
  });

  const nota = (aciertos / examen.length) * 10;
  $("nota").textContent = `${nota.toLocaleString("es-ES", { maximumFractionDigits: 2 })} / 10`;
  $("nota").className = "nota " + (nota >= 5 ? "aprobado" : "suspenso");
  $("detalle").textContent =
    `${aciertos} aciertos y ${fallos.length} fallos (incluidas las no contestadas).`;

  $("por-temas").innerHTML = "";
  Object.keys(porTema).sort((a, b) => a - b).forEach((t) => {
    $("por-temas").appendChild(
      crear("li", "", `${TEMAS[t]}: ${porTema[t].bien} de ${porTema[t].total}`));
  });

  $("resultado").hidden = false;
  $("barra").hidden = true;
  $("btn-corregir").hidden = true;
  $("btn-fallos").hidden = fallos.length === 0;
  $("btn-repetir").hidden = false;
  $("btn-nuevo").hidden = false;
  document.querySelector(".filtro").hidden = fallos.length === 0;
  $("resultado").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function pintarInicio() {
  $("total-banco").textContent = `${BANCO.length} preguntas`;
  const lista = $("lista-temas");
  lista.innerHTML = "";
  TEMAS.forEach((nombre) => lista.appendChild(crear("li", "", nombre)));

  const vistas = leerVistas();
  const n = BANCO.filter((p) => vistas[p.q]).length;
  $("progreso").textContent = `Has visto ${n} de ${BANCO.length} preguntas.`;
}

function irAlInicio() {
  if (!corregido && contestadas() > 0 &&
      !confirm("Vas a perder las respuestas de este examen. ¿Salir?")) {
    return;
  }
  $("examen").hidden = true;
  $("inicio").hidden = false;
  pintarInicio();
  window.scrollTo(0, 0);
}

$("btn-empezar").addEventListener("click", () => empezar(elegirPreguntas()));
$("btn-nuevo").addEventListener("click", () => empezar(elegirPreguntas()));
$("btn-repetir").addEventListener("click", () => empezar(examen.map((x) => x.pregunta)));
$("btn-fallos").addEventListener("click", () => empezar(fallos));
$("btn-corregir").addEventListener("click", corregir);
$("btn-inicio").addEventListener("click", irAlInicio);
$("preguntas").addEventListener("change", (e) => {
  revelar(Number(e.target.name.slice(1)));
  actualizarAvance();
});
$("preguntas").addEventListener("submit", (e) => e.preventDefault());
$("solo-fallos").addEventListener("change", (e) => {
  document.querySelectorAll(".pregunta.bien").forEach((c) => { c.hidden = e.target.checked; });
});
$("btn-reiniciar").addEventListener("click", () => {
  if (confirm("¿Borrar el registro de preguntas vistas?")) {
    guardarVistas({});
    pintarInicio();
  }
});

pintarInicio();
