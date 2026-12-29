// New Haven: carta con pedidos por QR, cocina, caja, ventas y ajustes.
// Habla con la API de Cloudflare (src/index.js). Los estilos están en app.css.
"use strict";
const API_URL = "https://comi-rap-api.niniferchachita1999.workers.dev/api";
const METODOS = ["Efectivo", "Transf. Banco de Loja", "Transf. Banco Pichincha"];

// ==================== UTILIDADES ====================
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plata = n => "$" + (Number(n) || 0).toFixed(2);
const red = n => Math.round(n * 100) / 100;
const plano = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const leer = (k, def = null) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch (e) { return def; } };
const jsonDe = (t, def) => { try { return JSON.parse(t) ?? def; } catch (e) { return def; } };
// Fecha y hora de Ecuador (UTC-5), igual que la API
const fechaEC = (d = new Date()) => new Date(d.getTime() - 5 * 3600e3).toISOString().replace("T", " ").slice(0, 19);
const diaEC = (menos = 0) => fechaEC(new Date(Date.now() - menos * 864e5)).slice(0, 10);
const minutosDe = f => Math.max(0, Math.floor((Date.now() - new Date(String(f).replace(" ", "T") + "-05:00").getTime()) / 60000)) || 0;
const espera = m => m < 1 ? "ahora" : m < 60 ? m + " min" : `${Math.floor(m / 60)} h ${m % 60} min`;
const bonita = iso => { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a}`; };

const TRAZOS = {
  atras: '<path d="M19 12H5M11 6l-6 6 6 6"/>', mas: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', lupa: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  Pedido: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', Cocina: '<path d="M12 3c1 4 6 5 6 11a6 6 0 01-12 0c0-3 2-4 2-7 2 1 3 2 4 4 1-2 1-5 0-8z"/>', Caja: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9v6M18 9v6"/>',
  Ventas: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>', Ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', salir: '<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>',
  impresora: '<path d="M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z"/>', lapiz: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', basura: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', sube: '<path d="M12 19V5M6 11l6-6 6 6"/>', baja: '<path d="M12 5v14M6 13l6 6 6-6"/>', sonido: '<path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 010 6"/>', mudo: '<path d="M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4"/>', llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>'
};
const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[n]}</svg>`;

// Librerías pesadas: solo se descargan cuando se usan
const _libs = {};
const LIB = {
  pdf: ["https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js", "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js"],
  excel: ["https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"], qr: ["https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"]
};
const cargar = n => _libs[n] ||= LIB[n].reduce((p, src) => p.then(() => new Promise((ok, mal) => {
  const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); delete _libs[n]; mal(new Error("No se pudo descargar una herramienta. Revise su internet.")); }; document.head.appendChild(s);
})), Promise.resolve());

// ---- avisos cortos y preguntas ----
function aviso(texto, { mal = false, boton, alTocar, dura = mal ? 6000 : 3200 } = {}) {
  const c = $("#avisos"), a = document.createElement("div"); a.className = "aviso" + (mal ? " mal" : ""); a.append(texto);
  if (boton) { const b = document.createElement("button"); b.textContent = boton; b.onclick = () => { a.remove(); alTocar(); }; a.append(b); }
  while (c.children.length > 2) c.firstChild.remove();
  c.append(a);
  if (c.showPopover) { c.popover = "manual"; try { c.hidePopover(); } catch (e) {} try { c.showPopover(); } catch (e) {} }   // por encima de las ventanas
  setTimeout(() => a.remove(), dura);
}
const falla = (que) => aviso(`${que} ${ultimoError}`, { mal: true });
function ventana(titulo, cuerpo, { pie = "", clase = "", alCerrar } = {}) {
  const d = document.createElement("dialog"); d.className = clase; d.setAttribute("aria-label", titulo);
  d.innerHTML = `<header><h2>${esc(titulo)}</h2><button type="button" class="cerrar" data-a="cerrar" aria-label="Cerrar">${ico("x")}</button></header><div class="cuerpo">${cuerpo}</div>${pie ? `<footer>${pie}</footer>` : ""}`;
  d.addEventListener("close", () => { d.remove(); alCerrar && alCerrar(); });
  d.addEventListener("mousedown", e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal(); return d;
}
const preguntar = (titulo, texto, si, peligro) => new Promise(ok => {
  let r = false;
  const d = ventana(titulo, `<p>${esc(texto)}</p>`, { pie: `<div class="dos"><button class="btn" data-a="cerrar">Volver</button><button class="btn ppal" id="q-si">${esc(si)}</button></div>`, alCerrar: () => ok(r) });
  $("#q-si", d).onclick = () => { r = true; d.close(); };
});
// Deshabilita el botón mientras trabaja, para que un doble toque no repita la acción
async function ocupado(b, fn) { if (b && b.disabled) return; if (b) b.disabled = true; try { return await fn(); } finally { if (b) b.disabled = false; } }

// ==================== API Y SESIÓN ====================
let sesion = null, ultimoError = "";
async function api(ruta, metodo = "GET", cuerpo) {
  ultimoError = "";
  try {
    const h = {}; if (cuerpo) h["Content-Type"] = "application/json"; if (sesion) h.Authorization = "Bearer " + sesion.token;
    const r = await fetch(API_URL + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const d = await r.json().catch(() => null);
    if (r.status === 401 && sesion && ruta !== "/login") { salir(); aviso("Su sesión venció. Ingrese de nuevo.", { mal: true }); return null; }
    if (!r.ok) { ultimoError = (d && d.error) || "Error " + r.status; return null; }
    return d;
  } catch (e) { ultimoError = "Sin conexión. Revise el internet e intente otra vez."; return null; }
}
function recuperarSesion() {
  const s = leer("pos_session"); localStorage.removeItem("pos_current_user");
  try { const p = JSON.parse(atob(s.token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))); if (p.exp > Date.now()) return s; } catch (e) {}
  guardar("pos_session", null); return null;
}
function salir() { sesion = null; guardar("pos_session", null); sessionStorage.removeItem("nh_vista"); $$("dialog").forEach(d => d.close()); carrito = []; factura = null; quien = ""; activos = null; mostrarEntrada(); }

// ==================== CARTA ====================
let carta = { secciones: [], productos: [], salsas: [], config: {} };
const cfg = (k, def) => jsonDe(carta.config[k], def);
const nombreLocal = () => String(carta.config.nombre_negocio || "New Haven").replace(/\s*POS( Pro)?$/i, "");
const logo = () => carta.config.logo_negocio || "icon-192.png";
const agotado = id => cfg("agotados", []).map(Number).includes(Number(id));
const ORDEN = ["pizza", "hamburg", "alita", "acompan", "papa", "jugo", "bebida", "cerveza", "caliente"];
async function cargarCarta() {
  const [secciones, productos, salsas, config] = await Promise.all(["/categorias", "/productos", "/salsas", "/config"].map(r => api(r)));
  if (!secciones || !productos || !config) return false;
  carta = { secciones, productos, salsas: salsas || [], config }; guardar("nh_carta", carta); return true;
}
// Secciones en el orden elegido en Ajustes (o uno lógico: primero la comida, al final las bebidas)
function seccionesOrdenadas() {
  const orden = cfg("orden_secciones", []), peso = n => { const i = orden.indexOf(n); if (i >= 0) return i; const k = ORDEN.findIndex((x, j) => plano(n).includes(x) && !(x === "bebida" && plano(n).includes("caliente"))); return 100 + (k < 0 ? 50 : k); };
  return carta.secciones.map(s => s).sort((a, b) => peso(a.nombre) - peso(b.nombre));
}
function gruposDeCarta() {
  const g = seccionesOrdenadas().map(s => ({ nombre: s.nombre, items: carta.productos.filter(p => p.categoria === s.nombre) }));
  const otros = carta.productos.filter(p => !carta.secciones.some(s => s.nombre === p.categoria)); if (otros.length) g.push({ nombre: "Otros", items: otros });
  g.forEach(x => x.items.sort((a, b) => a.precio - b.precio || a.nombre.localeCompare(b.nombre, "es")));
  return g.filter(x => x.items.length);
}
// Lo que hay que elegir en un producto. Se configura en Ajustes; si no, se deduce de la propia carta.
const SABORES = ["Pepperoni", "Hawaiana", "Meat Lovers", "Carne", "Veggie Lovers", "Pollo BBQ", "Porky's"], ESPECIALES = ["New Haven Especial", "Carne", "Pollo"];
function eleccionDe(p) {
  const c = cfg("opciones_productos", {})[p.id]; if (c) return c.lista && c.lista.length ? c : null;
  const t = p.nombre + " " + (p.descripcion || "");
  if (/pizza/i.test(p.categoria)) return /especial/i.test(p.nombre) ? { titulo: "Especialidad", max: 1, lista: ESPECIALES } : { titulo: "Sabor", max: Number((t.match(/hasta (\d) sabor/i) || [])[1]) || 1, lista: SABORES };
  if (/mora/i.test(t) && /tomate de [aá]rbol/i.test(t)) return { titulo: "Sabor", max: 1, lista: ["Mora", "Tomate de árbol"] };
  return null;
}
function gruposDeOpciones(p) {
  const g = [], e = eleccionDe(p); if (e) g.push(e);
  if (p.requiere_salsa && carta.salsas.length) g.push({ titulo: "Salsa o término", max: 2, lista: carta.salsas.map(s => s.nombre) });
  return g;
}
// "Classic Burger [BBQ, Picante] (sin cebolla)" -> partes, para mostrarlo ordenado
function partir(nombre) { const m = String(nombre).match(/^(.*?) \[(.*?)\](?: \((.*)\))?$/); return m ? { base: m[1], extra: [m[2], m[3]].filter(Boolean) } : { base: String(nombre), extra: [] }; }
const itemsDe = p => { const a = Array.isArray(p.items) ? p.items : jsonDe(p.items, []); return (Array.isArray(a) ? a : []).map(i => ({ ...i, cantidad: Number(i.cantidad) || 1, precio: Number(i.precio) || 0 })); };

// ==================== PEDIDO EN CURSO ====================
let carrito = [], factura = null, quien = "", mesaQR = null, enviando = false;
const totalCarrito = () => red(carrito.reduce((a, i) => a + i.precio * i.cantidad, 0)), piezas = () => carrito.reduce((a, i) => a + i.cantidad, 0);
const claveCarrito = () => "nh_carrito_" + (mesaQR || "personal");
const cuantos = id => carrito.filter(i => i.id === id).reduce((a, i) => a + i.cantidad, 0);
function cambiarCarrito(nombre, precio, delta, id) {
  let i = carrito.find(x => x.nombre === nombre && x.precio === precio);
  if (!i) { if (delta <= 0) return; i = { nombre, precio, cantidad: 0, ...(id ? { id } : {}) }; carrito.push(i); }
  i.cantidad = Math.min(200, i.cantidad + delta); if (i.cantidad <= 0) carrito = carrito.filter(x => x !== i);
  pintarPedido(id);
}
// Si la carta cambió mientras se armaba el pedido, se corrigen precios y se quita lo que ya no existe
function revisarCarrito() {
  const antes = carrito.length;
  carrito = carrito.filter(i => !i.id || (carta.productos.some(p => p.id === i.id) && !agotado(i.id)));
  carrito.forEach(i => { const p = i.id && carta.productos.find(x => x.id === i.id); if (p) i.precio = Number(p.precio); });
  if (carrito.length < antes) aviso("Quitamos del pedido algo que ya no está disponible.");
}
function controlDe(p) {
  const n = cuantos(p.id);
  if (agotado(p.id)) return `<span class="sin">Agotado</span>`;
  if (n && !gruposDeOpciones(p).length) return `<div class="pasos"><button data-a="menos" data-id="${p.id}" aria-label="Quitar uno de ${esc(p.nombre)}">${ico("menos")}</button><b>${n}</b><button data-a="agregar" data-id="${p.id}" aria-label="Agregar otro ${esc(p.nombre)}">${ico("mas")}</button></div>`;
  return `<button class="mas" data-a="agregar" data-id="${p.id}" aria-label="Agregar ${esc(p.nombre)}">${ico("mas")}${n ? `<b>${n}</b>` : ""}</button>`;
}
function htmlCarta() {
  const g = gruposDeCarta();
  if (!g.length) return `<div class="vacio"><strong>La carta está vacía</strong>Agregue productos en Ajustes.</div>`;
  return `<div class="herramientas"><div class="buscar">${ico("lupa")}<input class="entrada" type="search" id="buscar" placeholder="Buscar en la carta" aria-label="Buscar en la carta" autocomplete="off"></div>
    <div class="volver oculto" id="volver"><button class="btn chico" data-a="regresar">${ico("atras")} Regresar</button><h2></h2></div></div>
    <div id="indice"><h2>¿Qué se le antoja?</h2><div class="cajones">${g.map((s, i) => `<button class="cajon" data-a="abrirSeccion" data-i="${i}"><span class="dibujo" aria-hidden="true">${dibujo(s.nombre)}</span><b>${esc(s.nombre)}</b><small>${plural(s.items.length, "producto", "productos")}</small></button>`).join("")}</div></div>
    ${g.map((s, i) => `<section class="seccion oculto" id="sec-${i}" data-n="${esc(s.nombre)}"><h2>${esc(s.nombre)}</h2><div class="platos">${s.items.map(p => `<article class="plato${agotado(p.id) ? " agotado" : ""}" data-p="${p.id}" data-t="${esc(plano(p.nombre + " " + (p.descripcion || "") + " " + s.nombre))}">
      ${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : ""}<div class="datos"><h3>${esc(p.nombre)}</h3>${p.descripcion ? `<p class="desc">${esc(p.descripcion)}</p>` : ""}<span class="precio">${plata(p.precio)}</span></div><div class="ctl">${controlDe(p)}</div></article>`).join("")}</div></section>`).join("")}
    <button class="btn ancho oculto" id="otra" data-a="regresar">Elegir otra sección</button>
    <div class="vacio oculto" id="sinres"><strong>No encontramos eso</strong>Pruebe con otra palabra, por ejemplo «pizza» o «cola».</div>`;
}
// La carta tiene dos pasos: primero las secciones; al tocar una, solo sus productos.
let seccionAbierta = null;
function pintarCarta() {
  if (!$("#indice")) return;
  const q = ($("#buscar") || {}).value || "", p = plano(q).trim().split(/\s+/).filter(Boolean); let hay = 0;
  if (seccionAbierta && !$$(".seccion").some(s => s.dataset.n === seccionAbierta)) seccionAbierta = null;
  $$(".seccion").forEach(s => {
    let n = 0; $$(".plato", s).forEach(a => { const v = p.every(x => a.dataset.t.includes(x)); a.classList.toggle("oculto", !v); n += v; });
    const ver = p.length ? n > 0 : s.dataset.n === seccionAbierta; s.classList.toggle("oculto", !ver); s.classList.toggle("abierta", !p.length); if (ver) hay += n;   // al buscar se muestran todas las secciones
  });
  const dentro = !p.length && !!seccionAbierta;
  $("#indice").classList.toggle("oculto", !!p.length || dentro); $("#sinres").classList.toggle("oculto", !p.length || hay > 0);
  $("#volver").classList.toggle("oculto", !dentro); $("#otra").classList.toggle("oculto", !dentro); if (dentro) $("#volver h2").textContent = seccionAbierta;
}
function irASeccion(nombre) {
  seccionAbierta = nombre; const b = $("#buscar"); if (b) b.value = ""; pintarCarta();
  const t = $(".cliente .queso"); scrollTo(0, t && scrollY > t.offsetHeight ? t.offsetHeight : t ? scrollY : 0);
}
// El botón "atrás" del celular también regresa a las secciones
addEventListener("popstate", e => { if ($("#indice")) irASeccion((e.state && e.state.sec) || null); });
function dibujo(n) { const t = plano(n), m = [["pizza", "🍕"], ["hamburg", "🍔"], ["alita", "🍗"], ["pollo", "🍗"], ["salchi", "🌭"], ["hot dog", "🌭"], ["acompan", "🍟"], ["papa", "🍟"], ["jugo", "🧃"], ["batido", "🥤"], ["cerveza", "🍺"], ["caliente", "☕"], ["caf", "☕"], ["bebida", "🥤"], ["gaseosa", "🥤"], ["postre", "🍰"], ["helado", "🍨"], ["ensalada", "🥗"], ["sopa", "🍲"], ["sand", "🥪"], ["combo", "🎁"], ["desayuno", "🍳"], ["carne", "🥩"], ["parrilla", "🥩"], ["pescado", "🐟"], ["marisco", "🦐"], ["taco", "🌮"], ["pasta", "🍝"]]; return (m.find(([k]) => t.includes(k)) || [0, "🍽️"])[1]; }
const cuantasMesas = () => Math.min(60, Math.max(1, Number(carta.config.num_mesas) || 10));
function htmlComanda() {
  const lineas = carrito.map((i, n) => { const p = partir(i.nombre); return `<li><div class="q"><b>${esc(p.base)}</b>${p.extra.map(x => `<small>${esc(x)}</small>`).join("")}<span class="v">${plata(i.precio * i.cantidad)}</span></div><div class="pasos"><button data-a="linea" data-n="${n}" data-d="-1" aria-label="Quitar uno">${ico("menos")}</button><b>${i.cantidad}</b><button data-a="linea" data-n="${n}" data-d="1" aria-label="Agregar uno">${ico("mas")}</button></div></li>`; }).join("");
  const esMesa = /^Mesa \d+$/.test(quien);
  const para = mesaQR ? `<label class="campo"><span>${mesaQR === "qr" ? "Su nombre o número de mesa" : "Su nombre (opcional)"}</span><input id="quien" maxlength="40" value="${esc(quien)}" autocomplete="given-name"></label>`
    : `<div><p class="grupo-t">¿Para quién es?</p><div class="mesas">${Array.from({ length: cuantasMesas() }, (_, i) => `<button data-a="mesa" data-m="Mesa ${i + 1}" aria-pressed="${quien === "Mesa " + (i + 1)}" aria-label="Mesa ${i + 1}">${i + 1}</button>`).join("")}</div><input class="entrada" id="quien" maxlength="60" style="margin-top:8px" placeholder="O escriba un nombre, para llevar…" aria-label="Nombre del cliente" value="${esc(esMesa ? "" : quien)}"></div>`;
  return `<div class="cuerpo pila"><h2>${mesaQR ? "Su pedido" : "Pedido"}</h2>
    ${carrito.length ? `<ul class="lineas">${lineas}</ul>` : `<div class="vacio"><strong>Todavía no hay nada</strong>Toque el botón + de lo que se le antoje.</div>`}
    ${mesaQR ? "" : `<button class="enlace" style="justify-self:start" data-a="especial">Agregar algo fuera de carta</button>`}
    ${carrito.length ? para + `<button class="btn" data-a="factura">${factura ? `Factura a ${esc(factura.fact_razon)}` : "Quiero factura con datos"}</button>` : ""}
    ${mesaQR || !carrito.length ? "" : `<label class="interruptor"><input type="checkbox" id="ticket-auto" ${leer("nh_ticket", true) ? "checked" : ""}> Imprimir ticket al enviar</label>`}</div>
    <footer><div class="total"><span>Total</span><strong>${plata(totalCarrito())}</strong></div><button class="btn ppal ancho" data-a="enviar" ${carrito.length ? "" : "disabled"}>Enviar a cocina</button></footer>`;
}
function pintarPedido(id) {
  guardar(claveCarrito(), carrito.length ? { carrito, factura, quien, t: Date.now() } : null);
  $$(".plato").forEach(a => { const n = Number(a.dataset.p); if (id === undefined || n === id) { const p = carta.productos.find(x => x.id === n); if (p) { const c = $(".ctl", a); c.innerHTML = controlDe(p); if (n === id) { c.firstElementChild.classList.add("salto"); } } } });
  $$(".comanda").forEach(c => { const s = $(".cuerpo", c), y = s ? s.scrollTop : 0; c.innerHTML = htmlComanda(); $(".cuerpo", c).scrollTop = y; });
  const b = $(".barra-pedido"); if (b) { b.classList.toggle("oculto", !carrito.length); b.innerHTML = `<span class="n">${piezas()}</span><span>Ver ${mesaQR ? "mi " : ""}pedido</span><span class="t">${plata(totalCarrito())}</span>`; }
}
const htmlPedir = () => `<div class="carta">${htmlCarta()}</div><aside class="comanda fija" aria-label="Pedido"></aside><button class="barra-pedido oculto" data-a="verPedido"></button>`;
function recuperarCarrito() { const g = leer(claveCarrito()); if (g && Date.now() - g.t < 3 * 3600e3) { carrito = g.carrito || []; factura = g.factura || null; quien = g.quien || ""; } }

function elegirOpciones(p) {
  const g = gruposDeOpciones(p);
  const d = ventana(p.nombre, `<form class="pila">${p.descripcion ? `<p class="nota">${esc(p.descripcion)}</p>` : ""}
    ${g.map((x, i) => `<fieldset class="opciones" data-max="${x.max}" data-t="${esc(x.titulo)}"><legend>${esc(x.titulo)} <span>${x.max > 1 ? `elija hasta ${x.max}` : "elija 1"}</span></legend>${x.lista.map(o => `<label><input type="${x.max > 1 ? "checkbox" : "radio"}" name="g${i}" value="${esc(o)}"><span class="o">${esc(o)}</span></label>`).join("")}</fieldset>`).join("")}
    <label class="campo"><span>¿Algún detalle?</span><input name="nota" maxlength="80" placeholder="Ej.: sin cebolla" autocomplete="off"></label><p class="error oculto"></p></form>`,
    { pie: `<div class="fila"><div class="pasos"><button type="button" data-d="-1" aria-label="Menos">${ico("menos")}</button><b>1</b><button type="button" data-d="1" aria-label="Más">${ico("mas")}</button></div><button class="btn ppal crece" id="op-ok"></button></div>` });
  let n = 1; const f = $("form", d), boton = () => { $("#op-ok", d).textContent = `Agregar ${plata(p.precio * n)}`; $(".pasos b", d).textContent = n; }; boton();
  $$(".pasos button", d).forEach(b => b.onclick = () => { n = Math.min(50, Math.max(1, n + Number(b.dataset.d))); boton(); });
  f.onchange = () => $$("fieldset", d).forEach(s => { const max = Number(s.dataset.max), m = $$("input:checked", s).length; if (max > 1) $$("input", s).forEach(i => i.disabled = !i.checked && m >= max); $(".error", d).classList.add("oculto"); });
  const listo = () => {
    const el = [];
    for (const s of $$("fieldset", d)) { const v = $$("input:checked", s).map(i => i.value); if (!v.length) { const e = $(".error", d); e.textContent = `Falta elegir: ${s.dataset.t.toLowerCase()}.`; e.classList.remove("oculto"); s.scrollIntoView({ block: "center" }); return; } el.push(...v); }
    const nota = f.nota.value.trim().replace(/[\[\]()]/g, ""); d.close();
    cambiarCarrito(`${p.nombre} [${el.join(", ")}]${nota ? ` (${nota})` : ""}`, Number(p.precio), n, p.id);
  };
  $("#op-ok", d).onclick = listo; f.onsubmit = e => { e.preventDefault(); listo(); };
}
function pedirFactura(datos, alGuardar) {
  const f = datos || {}, campo = (k, t, x = "") => `<label class="campo"><span>${t}</span><input name="${k}" maxlength="120" value="${esc(f[k] === "N/A" ? "" : f[k])}" ${x}></label>`;
  const d = ventana("Datos de factura", `<form class="pila" id="ff">${campo("fact_ruc", "RUC o cédula", 'inputmode="numeric" maxlength="13"')}${campo("fact_razon", "Nombre o razón social", 'autocomplete="name"')}${campo("fact_dir", "Dirección", 'autocomplete="street-address"')}${campo("fact_phone", "Teléfono", 'type="tel" autocomplete="tel"')}${campo("fact_email", "Correo", 'type="email" autocomplete="email"')}<p class="error oculto"></p></form>`,
    { pie: `<button class="btn ppal ancho" form="ff">Guardar datos</button>${datos ? `<button class="btn ancho" id="ff-no">Sin datos de factura</button>` : ""}` });
  $("form", d).onsubmit = e => {
    e.preventDefault(); const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.trim()])), er = $(".error", d);
    const mal = !/^\d{10}(\d{3})?$/.test(v.fact_ruc) ? "La cédula tiene 10 números y el RUC 13." : !v.fact_razon ? "Escriba el nombre o la razón social." : "";
    if (mal) { er.textContent = mal; er.classList.remove("oculto"); return; }
    d.close(); alGuardar(v);
  };
  if (datos) $("#ff-no", d).onclick = () => { d.close(); alGuardar(null); };
}
async function enviarPedido(b) {
  const campo = b.closest(".comanda").querySelector("#quien"); if (campo && (mesaQR || campo.value.trim())) quien = campo.value.trim();
  const cliente = mesaQR && mesaQR !== "qr" ? `Mesa ${mesaQR}${quien ? " · " + quien : ""}` : quien;
  if (!cliente) { aviso(mesaQR ? "Escriba su nombre o su mesa." : "Elija la mesa o escriba un nombre.", { mal: true }); campo && campo.focus(); return; }
  if (enviando) return; enviando = true; b.disabled = true; b.textContent = "Enviando…";
  const items = carrito.map(i => ({ ...i })), r = await api("/pedidos", "POST", { cliente, items, fact_razon: cliente, ...(factura || {}) });
  enviando = false;
  if (!r) { falla("No se envió el pedido."); if (mesaQR) { await cargarCarta(); mostrarCliente(); } else pintarPedido(); return; }
  carrito = []; factura = null; if (!mesaQR) quien = ""; pintarPedido(); $$("dialog").forEach(d => d.close());
  if (mesaQR) { const l = leer("nh_mios", []).filter(x => Date.now() - x.t < 6 * 3600e3); l.push({ id: r.id, cod: r.seguimiento, total: r.total ?? items.reduce((a, i) => a + i.precio * i.cantidad, 0), t: Date.now() }); guardar("nh_mios", l); mostrarSeguimiento(); }
  else { conocidos && conocidos.add(r.id); aviso(`Pedido ${r.id} de ${cliente} enviado a cocina.`); if (leer("nh_ticket", true)) imprimirTicket({ id: r.id, cliente, items, mesero: sesion.user.nombre, fecha_hora: r.fecha_hora }); refrescar(true); }
}

// ==================== CLIENTE CON QR ====================
function mostrarCliente() {
  clearTimeout(relojSigue); document.title = nombreLocal(); revisarCarrito();
  const mios = leer("nh_mios", []).filter(x => x.cod && Date.now() - x.t < 6 * 3600e3);
  $("#app").innerHTML = `<div class="cliente"><header class="queso"><div class="marca"><img src="${esc(logo())}" alt=""><div style="flex:1"><h1>${esc(nombreLocal())}</h1><p>${mesaQR === "qr" ? "Pida desde su celular" : "Mesa " + esc(mesaQR)}</p></div>${mios.length ? `<button class="btn chico" data-a="seguir">Ver cómo va</button>` : ""}</div></header><main class="pedir conpedido">${htmlPedir()}</main></div>`;
  pintarPedido(); pintarCarta();
}
let relojSigue = null;
async function mostrarSeguimiento() {
  clearTimeout(relojSigue);
  const mios = leer("nh_mios", []).filter(x => x.cod && Date.now() - x.t < 6 * 3600e3), u = mios[mios.length - 1];
  if (!$(".sigue")) scrollTo(0, 0);
  const pinta = (estado) => {
    const paso = { pendiente: 1, listo: 2, cobrado: 2 }[estado] ?? 0, T = { pendiente: ["En la cocina", "Ya lo estamos preparando."], listo: ["¡Listo!", "Su pedido ya sale."], cobrado: ["Gracias por venir", "Su cuenta está pagada."], anulado: ["Pedido anulado", "Consulte con el personal si fue un error."] }[estado] || ["Pedido enviado", "Lo recibimos en la cocina."];
    $("#app").innerHTML = `<div class="cliente"><header class="queso"><div class="marca"><img src="${esc(logo())}" alt=""><div><h1>${esc(nombreLocal())}</h1><p>${mesaQR === "qr" ? "" : "Mesa " + esc(mesaQR)}</p></div></div></header><main class="sigue" aria-live="polite">${u ? `<p class="num">Pedido ${u.id}</p>` : ""}<h2>${T[0]}</h2><p>${T[1]}</p>
      ${u && estado !== "anulado" ? `<ol class="camino">${["Enviado", "En la cocina", "Listo"].map((x, i) => `<li class="${i <= paso ? "ya" : ""} ${i === paso ? "ahora" : ""}">${x}</li>`).join("")}</ol>` : ""}
      ${mios.length ? `<p class="total"><span>${mios.length > 1 ? `Total de sus ${mios.length} pedidos` : "Total"}</span><strong>${plata(mios.reduce((a, x) => a + x.total, 0))}</strong></p>` : ""}<button class="btn ppal ancho" data-a="pedirMas">Pedir algo más</button></main></div>`;
  };
  if (!u) return pinta();
  if (!$(".sigue")) pinta(u.estado);
  const r = await api("/seguimiento/" + u.cod); if (!$(".sigue")) return;
  if (r && r.estado !== u.estado) { pinta(r.estado); if (r.estado === "listo") { campana(); navigator.vibrate && navigator.vibrate([200, 100, 200]); } guardar("nh_mios", mios.map(x => x === u ? { ...x, estado: r.estado } : x)); }
  if (!r || !["cobrado", "anulado"].includes(r.estado)) relojSigue = setTimeout(mostrarSeguimiento, 10000);
}

// ==================== PERSONAL: ENTRADA Y NAVEGACIÓN ====================
let instalar = null; window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); instalar = e; $("#instalar")?.classList.remove("oculto"); });
function mostrarEntrada() {
  document.title = nombreLocal();
  $("#app").innerHTML = `<div class="entrar"><div class="arriba"><img src="${esc(logo())}" alt=""><h1>${esc(nombreLocal())}</h1></div><div class="queso"></div><div class="abajo"><form class="pila" id="entrar"><label class="campo"><span>Usuario</span><input name="u" autocomplete="username" autocapitalize="none" required></label><label class="campo"><span>Contraseña</span><input name="p" type="password" autocomplete="current-password" required></label><p class="error oculto"></p><button class="btn ppal ancho">Ingresar</button><button type="button" class="btn ancho ${instalar ? "" : "oculto"}" id="instalar" data-a="instalar">Instalar en este equipo</button></form></div></div>`;
}
const VISTAS = { mesero: ["Pedido"], cocina: ["Cocina"], caja: ["Caja"], multitarea: ["Pedido", "Cocina", "Caja", "Ventas"], admin: ["Pedido", "Cocina", "Caja", "Ventas", "Ajustes"] };
const misVistas = () => VISTAS[sesion.user.rol] || VISTAS.mesero;
let vista = null, activos = null, conocidos = null;
function mostrarCasa() {
  const v = misVistas();
  $("#app").innerHTML = `<div class="casa${v.length < 2 ? " sola" : ""}"><header><img src="${esc(logo())}" alt=""><h1>${esc(nombreLocal())}</h1><p class="quien"><b>${esc(sesion.user.nombre)}</b>${esc({ admin: "Administración", multitarea: "Multitarea", mesero: "Mesero", caja: "Caja", cocina: "Cocina" }[sesion.user.rol] || "")}</p><button class="redondo" data-a="salir" aria-label="Cerrar sesión" title="Cerrar sesión">${ico("salir")}</button></header>
    <main class="vista" id="vista"></main><nav class="nav" aria-label="Principal">${v.map(x => `<button data-a="ir" data-v="${x}">${ico(x)}<span>${x === "Pedido" ? "Pedir" : x}</span></button>`).join("")}</nav></div>`;
  recuperarCarrito(); revisarCarrito(); const g = sessionStorage.getItem("nh_vista"); ir(v.includes(g) ? g : v[0]); refrescar(true);
}
function ir(v) {
  vista = v; sessionStorage.setItem("nh_vista", v); scrollTo(0, 0);
  $$(".nav button").forEach(b => b.dataset.v === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  const m = $("#vista"); m.className = "vista" + (v === "Pedido" ? " pedir conpedido" : ""); m.innerHTML = `<p class="cargando">Cargando…</p>`;
  ({ Pedido: verPedir, Cocina: verCocina, Caja: verCaja, Ventas: verVentas, Ajustes: verAjustes })[v]();
}
function verPedir() { $("#vista").innerHTML = htmlPedir(); pintarPedido(); pintarCarta(); }

// Campana suave cuando entra un pedido
let audio = null; const conSonido = () => leer("nh_sonido", true);
addEventListener("pointerdown", () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {} }, { passive: true });
function campana() { if (!audio || !conSonido()) return; [880, 1175].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .18; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .55); }); }

// Trae los pedidos abiertos; avisa si hay nuevos y repinta solo si algo cambió
let huella = "", nuevos = new Set(), pidiendo = false;
async function refrescar(forzar) {
  if (!sesion || (pidiendo && !forzar)) return; pidiendo = true;
  const r = await api("/pedidos?activos=1"); pidiendo = false; if (!sesion) return;
  if (!r) { if (forzar || !activos) errorEnVista(); return; }
  activos = r.filter(p => p.estado === "pendiente" || p.estado === "listo").sort((a, b) => a.id - b.id);
  const cocina = activos.filter(p => p.estado === "pendiente");
  nuevos = new Set(conocidos ? cocina.filter(p => !conocidos.has(p.id)).map(p => p.id) : []);
  if (nuevos.size && misVistas().includes("Cocina")) { campana(); if (vista !== "Cocina") aviso(`Nuevo pedido: ${cocina[cocina.length - 1].cliente}`, { boton: "Ver", alTocar: () => ir("Cocina") }); }
  conocidos = new Set([...(conocidos || []), ...activos.map(p => p.id)]);
  const poner = (v, n) => { const b = $(`.nav [data-v=${v}]`); if (!b) return; $("b", b)?.remove(); if (n) b.insertAdjacentHTML("beforeend", `<b>${n}</b>`); };
  poner("Cocina", cocina.length); poner("Caja", cuentas().length);
  const h = JSON.stringify(activos.map(p => [p.id, p.estado, p.items, p.total])), pinta = { Cocina: pintarCocina, Caja: pintarCaja }[vista];
  if (pinta && (h !== huella || forzar || !$(".comandas, .vacio"))) pinta(); huella = h;
}
function errorEnVista() { if (["Cocina", "Caja"].includes(vista) && !activos) $("#vista").innerHTML = `<div class="vacio"><strong>No se pudo cargar</strong>${esc(ultimoError)}<br><br><button class="btn" data-a="reintentar">Intentar de nuevo</button></div>`; else if (ultimoError) aviso(ultimoError, { mal: true }); }
setInterval(() => { if (!document.hidden && sesion) refrescar(); }, 8000);
setInterval(() => $$("[data-desde]").forEach(e => { const m = minutosDe(e.dataset.desde); e.textContent = espera(m); const t = e.closest(".ticket"); if (t && t.dataset.cocina) t.className = "ticket " + prisa(m); }), 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (sesion) refrescar(); else if ($(".sigue")) mostrarSeguimiento(); } });

// ==================== COCINA ====================
const prisa = m => m >= 20 ? "urge" : m >= 10 ? "tarde" : "";
const quienPide = p => String(p.cliente || "").replace(/^\[QR\]\s*/, "");
const lineasDe = (items, conPrecio) => itemsDe({ items }).map(i => { const x = partir(i.nombre); return `<li><b>${i.cantidad}</b><span>${esc(x.base)}${x.extra.map(e => `<em>${esc(e)}</em>`).join("")}</span>${conPrecio ? `<i>${plata(i.precio * i.cantidad)}</i>` : ""}</li>`; }).join("");
function verCocina() { if (activos) pintarCocina(); refrescar(true); }
function pintarCocina() {
  const l = activos.filter(p => p.estado === "pendiente");
  $("#vista").innerHTML = `<div class="cabeza"><h2>${l.length ? plural(l.length, "pedido por preparar", "pedidos por preparar") : "Cocina"}</h2><button class="btn chico" data-a="sonido">${ico(conSonido() ? "sonido" : "mudo")} ${conSonido() ? "Con sonido" : "Sin sonido"}</button></div>
    ${l.length ? `<div class="comandas">${l.map(p => { const m = minutosDe(p.fecha_hora); return `<article class="ticket ${prisa(m)} ${nuevos.has(p.id) ? "nuevo" : ""}" data-cocina="1"><div class="cima"><div><h3>${esc(quienPide(p))}</h3><small>Pedido ${p.id}, ${esc(String(p.mesero).replace("📱 Cliente QR", "desde el celular"))}</small></div><span class="reloj" data-desde="${esc(p.fecha_hora)}">${espera(m)}</span></div><ul>${lineasDe(p.items)}</ul><div class="pie"><button class="btn" data-a="ticket" data-id="${p.id}" aria-label="Imprimir ticket">${ico("impresora")}</button><button class="btn bien" data-a="listo" data-id="${p.id}">Listo</button></div></article>`; }).join("")}</div>` : `<div class="vacio"><strong>Todo al día</strong>Los pedidos nuevos aparecen aquí solos, con el más antiguo primero.</div>`}`;
}

// ==================== CAJA ====================
// Los pedidos de una misma mesa se juntan en una sola cuenta
function cuentas() {
  const m = new Map();
  (activos || []).forEach(p => { const n = quienPide(p), k = (n.match(/^mesa\s*(\d+)/i) || [])[1]; const c = k ? "Mesa " + k : "p" + p.id; const x = m.get(c) || { clave: c, nombre: k ? "Mesa " + k : n, pedidos: [] }; x.pedidos.push(p); m.set(c, x); });
  return [...m.values()].map(c => ({ ...c, total: red(c.pedidos.reduce((a, p) => a + Number(p.total), 0)), listo: c.pedidos.every(p => p.estado === "listo") })).sort((a, b) => b.listo - a.listo);
}
function verCaja() { if (activos) pintarCaja(); refrescar(true); }
function pintarCaja() {
  const c = cuentas();
  $("#vista").innerHTML = `<div class="cabeza"><h2>${c.length ? plural(c.length, "cuenta abierta", "cuentas abiertas") : "Caja"}</h2></div>${c.length ? `<div class="comandas">${c.map(x => `<article class="ticket cuenta"><div class="cima"><div><h3>${esc(x.nombre)}</h3><span class="estado ${x.listo ? "listo" : "pendiente"}">${x.listo ? "Listo en cocina" : "Preparándose"}</span></div><span class="reloj" style="font-size:18px" data-desde="${esc(x.pedidos[0].fecha_hora)}">${espera(minutosDe(x.pedidos[0].fecha_hora))}</span></div>
    ${x.pedidos.map(p => `<ul>${lineasDe(p.items, true)}</ul><div class="fila" style="padding:0 10px 4px;gap:0"><small class="crece" style="padding-left:6px;color:var(--humo)">Pedido ${p.id}</small><button class="redondo" data-a="editar" data-id="${p.id}" aria-label="Editar pedido ${p.id}" title="Editar">${ico("lapiz")}</button><button class="redondo" data-a="ticket" data-id="${p.id}" aria-label="Imprimir ticket ${p.id}" title="Imprimir">${ico("impresora")}</button></div>`).join("")}
    <div class="suma"><span>Total</span><strong>${plata(x.total)}</strong></div><div class="pie"><button class="btn ppal" data-a="cobrar" data-c="${esc(x.clave)}">Cobrar</button></div></article>`).join("")}</div>` : `<div class="vacio"><strong>No hay cuentas por cobrar</strong>Cuando alguien haga un pedido, su cuenta aparece aquí.</div>`}`;
}
function cobrar(clave) {
  const c = cuentas().find(x => x.clave === clave); if (!c) return refrescar(true);
  const conF = c.pedidos.find(p => p.fact_ruc && p.fact_ruc !== "Consumidor Final"); let fac = conF ? Object.fromEntries(["fact_ruc", "fact_razon", "fact_dir", "fact_phone", "fact_email"].map(k => [k, conF[k]])) : null;
  const sug = [...new Set([Math.ceil(c.total), ...[5, 10, 20, 50].map(b => Math.ceil(c.total / b) * b)])].filter(x => x > c.total).slice(0, 4);
  const d = ventana(`Cobrar ${c.nombre}`, `<div class="pila"><p class="total"><span>Total</span><strong style="font-size:46px">${plata(c.total)}</strong></p>
    <fieldset class="opciones metodos"><legend>¿Cómo paga?</legend>${METODOS.map((m, i) => `<label><input type="radio" name="metodo" value="${m}" ${i ? "" : "checked"}><span class="o">${m.replace("Transf.", "Transferencia")}</span></label>`).join("")}</fieldset>
    <div id="efectivo" class="pila"><label class="campo"><span>¿Con cuánto paga?</span><input id="recibe" type="number" inputmode="decimal" min="0" step="0.01" placeholder="${c.total.toFixed(2)}"></label><div class="billetes"><button type="button" class="btn chico" data-b="${c.total}">Justo</button>${sug.map(b => `<button type="button" class="btn chico" data-b="${b}">$${b}</button>`).join("")}</div><div class="vuelto oculto" id="vuelto"></div></div>
    <button type="button" class="btn" id="cob-fac"></button></div>`, { pie: `<button class="btn ppal ancho" id="cob-ok">Cobrar ${plata(c.total)}</button>` });
  const metodo = () => $("input[name=metodo]:checked", d).value, rec = $("#recibe", d), pf = () => $("#cob-fac", d).textContent = fac ? `Factura a ${fac.fact_razon}` : "Agregar datos de factura"; pf();
  const calc = () => { const ef = metodo() === "Efectivo", v = parseFloat(rec.value), x = $("#vuelto", d); $("#efectivo", d).classList.toggle("oculto", !ef); x.classList.toggle("oculto", isNaN(v)); const r = red(v - c.total); x.classList.toggle("falta", r < 0); x.innerHTML = `<span>${r < 0 ? "Falta" : "Vuelto"}</span><strong>${plata(Math.abs(r))}</strong>`; $("#cob-ok", d).disabled = ef && r < 0; };
  d.addEventListener("change", calc); rec.oninput = calc; $$("[data-b]", d).forEach(b => b.onclick = () => { rec.value = Number(b.dataset.b).toFixed(2); calc(); });
  $("#cob-fac", d).onclick = () => pedirFactura(fac, v => { fac = v; pf(); });
  $("#cob-ok", d).onclick = e => ocupado(e.target, async () => {
    const datos = { estado: "cobrado", metodo_pago: metodo(), ...(fac || (conF ? { fact_ruc: "Consumidor Final", fact_razon: c.nombre } : {})) }, v = parseFloat(rec.value), hechos = [];
    for (const p of c.pedidos) { if (!(await api("/pedidos/" + p.id, "PUT", datos))) { falla(hechos.length ? `Se cobró solo una parte (pedido ${hechos.join(", ")}).` : "No se pudo cobrar."); d.close(); return refrescar(true); } hechos.push(p.id); }
    d.close(); aviso(`${c.nombre} pagó ${plata(c.total)}.${datos.metodo_pago === "Efectivo" && v > c.total ? ` Vuelto: ${plata(v - c.total)}.` : ""}`, { dura: 6000 }); refrescar(true);
  });
}
function editarPedido(id) {
  const p = activos.find(x => x.id === id); if (!p) return; let l = itemsDe(p);
  const d = ventana(`Editar ${quienPide(p)}`, `<div class="pila comanda"><ul class="lineas"></ul><label class="campo"><span>Agregar de la carta</span><select><option value="">Elija un producto</option>${gruposDeCarta().map(g => `<optgroup label="${esc(g.nombre)}">${g.items.map(x => `<option value="${x.id}">${esc(x.nombre)}, ${plata(x.precio)}</option>`).join("")}</optgroup>`).join("")}</select></label></div>`,
    { pie: `<div class="total"><span>Nuevo total</span><strong></strong></div><div class="dos"><button class="btn peligro" id="ed-anular">Anular pedido</button><button class="btn ppal" id="ed-ok">Guardar cambios</button></div>` });
  const pinta = () => { $(".lineas", d).innerHTML = l.map((i, n) => { const x = partir(i.nombre); return `<li><div class="q"><b>${esc(x.base)}</b>${x.extra.map(e => `<small>${esc(e)}</small>`).join("")}<span class="v">${plata(i.precio * i.cantidad)}</span></div><div class="pasos"><button data-n="${n}" data-d="-1" aria-label="Quitar uno">${ico("menos")}</button><b>${i.cantidad}</b><button data-n="${n}" data-d="1" aria-label="Agregar uno">${ico("mas")}</button></div></li>`; }).join("") || `<li class="nota">Sin productos. Agregue algo o anule el pedido.</li>`; $("footer .total strong", d).textContent = plata(l.reduce((a, i) => a + i.precio * i.cantidad, 0)); $("#ed-ok", d).disabled = !l.length; }; pinta();
  $(".lineas", d).onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; const i = l[b.dataset.n]; i.cantidad += Number(b.dataset.d); l = l.filter(x => x.cantidad > 0); pinta(); };
  $("select", d).onchange = e => { const x = carta.productos.find(q => q.id === Number(e.target.value)); e.target.value = ""; if (!x) return; const y = l.find(i => i.nombre === x.nombre); y ? y.cantidad++ : l.push({ id: x.id, nombre: x.nombre, precio: Number(x.precio), cantidad: 1 }); pinta(); };
  $("#ed-ok", d).onclick = e => ocupado(e.target, async () => { if (await api("/pedidos/" + id, "PUT", { items: l })) { d.close(); aviso("Cambios guardados."); refrescar(true); } else falla("No se guardó."); });
  $("#ed-anular", d).onclick = async () => { if (!(await preguntar("Anular pedido", `El pedido ${id} de ${quienPide(p)} no se cobrará.`, "Anular pedido"))) return; if (await api("/pedidos/" + id, "PUT", { estado: "anulado" })) { d.close(); aviso("Pedido anulado."); refrescar(true); } else falla("No se pudo anular."); };
}

// ---- impresión sin ventanas emergentes ----
function imprimir(html) {
  $("#hoja-imp")?.remove(); const f = document.createElement("iframe"); f.id = "hoja-imp"; f.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0"; document.body.append(f);
  const w = f.contentWindow; w.document.open(); w.document.write(html); w.document.close();
  const im = [...w.document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })); Promise.all(im).then(() => setTimeout(() => { w.focus(); w.print(); }, 60));
}
function imprimirTicket(p, copia) {
  const l = itemsDe(p).map(i => { const x = partir(i.nombre); return `<div class="l"><b>${i.cantidad}x</b><span>${esc(x.base)}${x.extra.map(e => `<small>${esc(e)}</small>`).join("")}</span></div>`; }).join("");
  imprimir(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Ticket ${esc(p.id)}</title><style>@page{size:80mm auto;margin:0}body{font:13px Arial,sans-serif;width:72mm;margin:0 auto;padding:4mm 0;color:#000}h1{font-size:24px;margin:4px 0}header{text-align:center;border-bottom:2px dashed #000;padding-bottom:6px}img{max-width:100px;max-height:54px}.l{display:flex;gap:8px;font-size:17px;font-weight:bold;padding:6px 0;border-bottom:1px dotted #000}.l b{min-width:30px}small{display:block;font-size:14px}</style></head><body><header>${carta.config.logo_negocio ? `<img src="${esc(logo())}">` : ""}<h1>${esc(quienPide(p))}</h1>Pedido ${esc(p.id)}${copia ? " (copia)" : ""}</header><p>Atiende: ${esc(p.mesero)}<br>${esc(p.fecha_hora)}</p>${l}</body></html>`);
}

// ==================== VENTAS ====================
let rango = { desde: diaEC(), hasta: diaEC(), cual: "hoy" }, ventas = [];
const RANGOS = { hoy: ["Hoy", () => [diaEC(), diaEC()]], ayer: ["Ayer", () => [diaEC(1), diaEC(1)]], semana: ["7 días", () => [diaEC(6), diaEC()]], mes: ["Este mes", () => [diaEC().slice(0, 8) + "01", diaEC()]], todo: ["Todo", () => ["2020-01-01", diaEC()]] };
async function verVentas() {
  if (rango.cual && rango.cual !== "fecha") [rango.desde, rango.hasta] = RANGOS[rango.cual][1]();
  const mio = { ...rango }, r = await api(`/pedidos?desde=${rango.desde}&hasta=${rango.hasta}`); if (vista !== "Ventas" || mio.desde !== rango.desde || mio.hasta !== rango.hasta) return;
  if (!r) { $("#vista").innerHTML = `<div class="vacio"><strong>No se pudieron cargar las ventas</strong>${esc(ultimoError)}<br><br><button class="btn" data-a="rango" data-r="${rango.cual}">Intentar de nuevo</button></div>`; return; }
  ventas = r.filter(p => { const f = String(p.fecha_hora).slice(0, 10); return f >= rango.desde && f <= rango.hasta; });
  const cob = ventas.filter(p => p.estado === "cobrado"), total = cob.reduce((a, p) => a + Number(p.total), 0), horas = {}, prod = {}, met = {};
  cob.forEach(p => { const h = Number(String(p.fecha_hora).slice(11, 13)); horas[h] = (horas[h] || 0) + Number(p.total); met[p.metodo_pago] = (met[p.metodo_pago] || 0) + Number(p.total); itemsDe(p).forEach(i => { const b = partir(i.nombre).base; prod[b] = (prod[b] || 0) + i.cantidad; }); });
  const hs = Object.keys(horas).map(Number), h1 = Math.min(...hs), h2 = Math.max(...hs), mh = Math.max(...Object.values(horas)), top = Object.entries(prod).sort((a, b) => b[1] - a[1]).slice(0, 7), mets = Object.entries(met).sort((a, b) => b[1] - a[1]);
  const barras = (l, txt, max) => `<ul class="top">${l.map(([n, v]) => `<li><div class="r"><span>${esc(n)}</span><span>${txt(v)}</span></div><i style="width:${Math.max(2, v / max * 100)}%"></i></li>`).join("")}</ul>`;
  $("#vista").innerHTML = `<div class="cabeza"><h2>Ventas</h2><button class="btn chico" data-a="pdf">PDF para contabilidad</button></div>
    <div class="rango">${Object.entries(RANGOS).map(([k, v]) => `<button data-a="rango" data-r="${k}" aria-pressed="${rango.cual === k}">${v[0]}</button>`).join("")}<input class="entrada" type="date" id="dia" aria-label="Elegir un día" max="${diaEC()}" value="${rango.desde === rango.hasta ? rango.desde : ""}"></div>
    <div class="resumen"><div class="grande"><strong>${plata(total)}</strong>vendido</div><div><strong>${cob.length}</strong>${cob.length === 1 ? "pedido cobrado" : "pedidos cobrados"}</div><div><strong>${plata(cob.length ? total / cob.length : 0)}</strong>por pedido</div></div>
    ${cob.length ? `<div class="graficos"><section><h3>Por hora</h3><div class="horas" role="img" aria-label="Ventas por hora">${Array.from({ length: h2 - h1 + 1 }, (_, i) => h1 + i).map(h => `<div title="${h}:00, ${plata(horas[h])}"><i style="height:${(horas[h] || 0) / mh * 112}px"></i>${h}h</div>`).join("")}</div></section><section><h3>Lo más pedido</h3>${barras(top, v => v, top[0][1])}</section><section><h3>Cómo pagaron</h3>${barras(mets, plata, total)}</section></div>` : ""}
    ${ventas.length ? `<ul class="lista">${ventas.map(p => `<li><details><summary><span class="crece"><b>${esc(quienPide(p))}</b><small>${p.id}, ${bonita(String(p.fecha_hora).slice(0, 10))} ${String(p.fecha_hora).slice(11, 16)}${p.estado === "cobrado" ? "" : p.estado === "anulado" ? ", anulado" : ", sin cobrar"}</small></span><span class="monto ${p.estado === "anulado" ? "anulado" : ""}">${plata(p.total)}</span></summary>
      <div class="detalle"><p>${itemsDe(p).map(i => `${i.cantidad} ${esc(i.nombre)}`).join("<br>")}</p><dl><dt>Atendió</dt><dd>${esc(p.mesero)}</dd>${p.estado === "cobrado" ? `<dt>Pago</dt><dd>${esc(p.metodo_pago)}</dd>` : ""}${[["Factura", "fact_razon"], ["RUC o CI", "fact_ruc"], ["Dirección", "fact_dir"], ["Teléfono", "fact_phone"], ["Correo", "fact_email"]].filter(([, k]) => p[k] && p[k] !== "N/A").map(([t, k]) => `<dt>${t}</dt><dd>${esc(p[k])}</dd>`).join("")}</dl><div class="fila"><button class="btn chico" data-a="ticketVenta" data-id="${p.id}">Imprimir ticket</button>${p.estado === "cobrado" ? `<button class="btn chico peligro" data-a="anularCobro" data-id="${p.id}">Anular cobro</button>` : ""}</div></div></details></li>`).join("")}</ul>` : `<div class="vacio"><strong>Sin pedidos en estas fechas</strong>Pruebe con otro día.</div>`}`;
}
async function pdfContabilidad() {
  const l = ventas.filter(p => p.estado === "cobrado" && p.fact_ruc && p.fact_ruc !== "Consumidor Final"); if (!l.length) return aviso("No hay ventas con datos de factura en estas fechas.", { mal: true });
  await cargar("pdf"); const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }), fechas = rango.cual === "todo" ? "Todas las fechas" : rango.desde === rango.hasta ? bonita(rango.desde) : `${bonita(rango.desde)} al ${bonita(rango.hasta)}`;
  doc.setFontSize(17); doc.setTextColor(193, 41, 26); doc.text(`${nombreLocal()} - Reporte de facturación`, 14, 15); doc.setFontSize(10); doc.setTextColor(90); doc.text(`${fechas}. Generado el ${fechaEC().slice(0, 16)}`, 14, 22);
  doc.autoTable({ startY: 28, head: [["ID", "Fecha/Hora", "Razón Social", "RUC/CI", "Dirección", "Teléfono", "Correo", "Detalle", "Forma de pago", "Total"]], body: l.map(p => [p.id, p.fecha_hora, p.fact_razon, p.fact_ruc, p.fact_dir, p.fact_phone, p.fact_email, itemsDe(p).map(i => `${i.cantidad} ${i.nombre}`).join(", "), p.metodo_pago, plata(p.total)]), styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: [42, 23, 18] }, columnStyles: { 9: { halign: "right" } } });
  const y = doc.lastAutoTable.finalY + 10; doc.setFontSize(12); doc.setTextColor(0); doc.text(`Facturas: ${l.length}     Total: ${plata(l.reduce((a, p) => a + Number(p.total), 0))}`, 14, y); doc.save(`Facturacion_${rango.desde}_${rango.hasta}.pdf`);
}

// ==================== AJUSTES ====================
let pest = "carta", personal = [];
const PEST = { carta: "Carta", secciones: "Secciones y salsas", personal: "Personal", negocio: "Negocio y QR" };
const ponerConfig = async (k, v) => { const t = typeof v === "string" ? v : JSON.stringify(v); if (!(await api("/config", "POST", { clave: k, valor: t }))) { falla("No se guardó."); return false; } carta.config[k] = t; guardar("nh_carta", carta); return true; };
async function verAjustes() {
  const armar = c => { if (vista === "Ajustes") $("#vista").innerHTML = `<div class="cabeza"><h2>Ajustes</h2></div><div class="pestanas">${Object.entries(PEST).map(([k, t]) => `<button data-a="pest" data-k="${k}" aria-current="${k === pest}">${t}</button>`).join("")}</div>${c}`; };
  if (pest === "carta") armar(`<div class="fila"><div class="buscar crece">${ico("lupa")}<input class="entrada" type="search" id="buscar-adm" placeholder="Buscar producto" aria-label="Buscar producto"></div><button class="btn ppal" data-a="producto">Nuevo producto</button></div><div class="fila" style="margin-top:10px"><button class="btn chico" data-a="importar">Importar de Excel</button><button class="btn chico" data-a="plantilla">Descargar plantilla</button><button class="btn chico" data-a="cartaImpresa">Imprimir carta</button><input type="file" id="archivo-menu" class="oculto" accept=".xlsx,.xls,.csv"></div>
    ${gruposDeCarta().map(g => `<section data-g><h3 class="grupo-lista">${esc(g.nombre)}</h3><ul class="lista">${g.items.map(p => `<li class="renglon" data-t="${esc(plano(p.nombre + " " + g.nombre))}">${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : ""}<span class="crece"><b>${esc(p.nombre)}</b><small>${plata(p.precio)}</small></span><label class="interruptor"><input type="checkbox" data-agotado="${p.id}" ${agotado(p.id) ? "" : "checked"}> Hay</label><button class="redondo" data-a="producto" data-id="${p.id}" aria-label="Editar ${esc(p.nombre)}">${ico("lapiz")}</button></li>`).join("")}</ul></section>`).join("") || `<div class="vacio"><strong>Aún no hay productos</strong>Agregue el primero o importe un Excel.</div>`}`);
  if (pest === "secciones") { const s = seccionesOrdenadas(); armar(`<div class="columnas"><section class="hoja"><h3>Secciones de la carta</h3><p class="nota">Salen en este orden. Use las flechas para cambiarlo.</p><ul>${s.map((c, i) => `<li class="renglon" style="padding:6px 0"><span class="crece">${esc(c.nombre)}</span><button class="redondo" data-a="mover" data-i="${i}" data-d="-1" ${i ? "" : "disabled"} aria-label="Subir ${esc(c.nombre)}">${ico("sube")}</button><button class="redondo" data-a="mover" data-i="${i}" data-d="1" ${i < s.length - 1 ? "" : "disabled"} aria-label="Bajar ${esc(c.nombre)}">${ico("baja")}</button><button class="redondo" data-a="borrarDe" data-r="categorias" data-id="${c.id}" data-n="${esc(c.nombre)}" aria-label="Eliminar ${esc(c.nombre)}">${ico("basura")}</button></li>`).join("")}</ul><form class="fila" data-nuevo="categorias"><input class="entrada crece" name="n" maxlength="60" placeholder="Nueva sección" aria-label="Nueva sección" required><button class="btn ppal">Agregar</button></form></section>
    <section class="hoja"><h3>Salsas y términos</h3><p class="nota">Se ofrecen en los productos que piden salsa.</p><ul>${carta.salsas.map(c => `<li class="renglon" style="padding:6px 0"><span class="crece">${esc(c.nombre)}</span><button class="redondo" data-a="borrarDe" data-r="salsas" data-id="${c.id}" data-n="${esc(c.nombre)}" aria-label="Eliminar ${esc(c.nombre)}">${ico("basura")}</button></li>`).join("")}</ul><form class="fila" data-nuevo="salsas"><input class="entrada crece" name="n" maxlength="60" placeholder="Nueva salsa" aria-label="Nueva salsa" required><button class="btn ppal">Agregar</button></form></section></div>`); }
  if (pest === "personal") { armar(`<p class="cargando">Cargando…</p>`); personal = await api("/usuarios") || []; if (pest !== "personal") return; armar(`<div class="fila"><p class="nota crece">Cada persona ve solo lo que necesita: mesero toma pedidos, cocina prepara, caja cobra, multitarea hace todo eso y ve las ventas.</p><button class="btn ppal" data-a="persona">Agregar persona</button></div><ul class="lista" style="margin-top:14px">${personal.map((u, i) => `<li class="renglon"><span class="crece"><b>${esc(u.nombre)}</b><small>${esc(u.usuario)}, ${esc(u.rol)}</small></span><button class="redondo" data-a="persona" data-i="${i}" aria-label="Editar ${esc(u.nombre)}">${ico("lapiz")}</button><button class="redondo" data-a="borrarPersona" data-i="${i}" aria-label="Eliminar ${esc(u.nombre)}">${ico("basura")}</button></li>`).join("")}</ul>`); }
  if (pest === "negocio") armar(`<div class="columnas"><form class="hoja pila" id="f-negocio"><h3>Negocio</h3><label class="campo"><span>Nombre</span><input name="nombre" maxlength="40" value="${esc(nombreLocal())}" required></label><div class="fila"><img src="${esc(logo())}" alt="Logo actual" style="width:92px;height:84px;object-fit:contain"><label class="campo crece"><span>Cambiar logo</span><input type="file" name="logo" accept="image/*"><small>Suba una imagen grande, de 400 píxeles o más.</small></label></div><button class="btn ppal">Guardar negocio</button></form>
    <form class="hoja pila" id="f-mesas"><h3>Códigos QR de las mesas</h3><p class="nota">El cliente escanea el QR, ve la carta y pide desde su celular. También salen como botones al tomar un pedido.</p><label class="campo"><span>¿Cuántas mesas tiene?</span><input type="number" name="n" min="1" max="60" value="${cuantasMesas()}" required></label><button class="btn ppal">Guardar e imprimir QR</button></form></div>`);
}
async function recargarAjustes() { await cargarCarta(); if (vista === "Ajustes") verAjustes(); }
// Las fotos se achican antes de subirlas: la carta carga rápido en el celular
const achicar = (file, max, tipo = "image/webp") => new Promise((ok, mal) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { const e = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * e); c.height = Math.round(i.height * e); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL(tipo, .78)); }; i.onerror = () => mal(new Error("Esa imagen no se pudo leer. Use una foto JPG o PNG.")); i.src = u; });
function editarProducto(id) {
  const p = carta.productos.find(x => x.id === id) || {}, e = id ? eleccionDe(p) : null;
  if (!carta.secciones.length) return aviso("Primero cree una sección en «Secciones y salsas».", { mal: true });
  const d = ventana(id ? "Editar producto" : "Nuevo producto", `<form class="pila" id="fp"><label class="campo"><span>Nombre</span><input name="nombre" maxlength="120" required value="${esc(p.nombre)}"></label><div class="dos"><label class="campo"><span>Precio</span><input name="precio" type="number" inputmode="decimal" step="0.01" min="0.01" required value="${esc(p.precio)}"></label><label class="campo"><span>Sección</span><select name="categoria">${seccionesOrdenadas().map(s => `<option ${s.nombre === p.categoria ? "selected" : ""}>${esc(s.nombre)}</option>`).join("")}</select></label></div>
    <label class="campo"><span>Descripción</span><textarea name="descripcion" maxlength="300">${esc(p.descripcion)}</textarea></label><div class="fila">${p.imagen ? `<img src="${esc(p.imagen)}" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:12px">` : ""}<label class="campo crece"><span>${p.imagen ? "Cambiar foto" : "Foto"}</span><input type="file" name="foto" accept="image/*"></label></div>${p.imagen ? `<label class="interruptor"><input type="checkbox" name="sinfoto"> Quitar la foto</label>` : ""}
    <label class="interruptor"><input type="checkbox" name="salsa" ${p.requiere_salsa ? "checked" : ""}> El cliente elige salsa o término</label>
    <label class="campo"><span>Sabores u opciones para elegir</span><textarea name="lista" placeholder="Pepperoni, Hawaiana, Carne">${esc(e ? e.lista.join(", ") : "")}</textarea><small>Sepárelos con comas. Déjelo vacío si no hay que elegir.</small></label><label class="campo"><span>¿Cuántas puede elegir?</span><input name="max" type="number" min="1" max="6" value="${e ? e.max : 1}"></label><p class="error oculto"></p></form>`,
    { pie: `<div class="${id ? "dos" : ""}">${id ? `<button class="btn peligro" id="p-borrar">Eliminar</button>` : ""}<button class="btn ppal ${id ? "" : "ancho"}" form="fp">Guardar producto</button></div>` });
  $("form", d).onsubmit = ev => { ev.preventDefault(); const f = ev.target; ocupado($("[form=fp]", d), async () => {
    const er = t => { const x = $(".error", d); x.textContent = t; x.classList.remove("oculto"); x.scrollIntoView(); }; let imagen = f.sinfoto?.checked ? "" : p.imagen || "";
    try { if (f.foto.files[0]) imagen = await achicar(f.foto.files[0], 480); } catch (x) { return er(x.message); }
    const datos = { nombre: f.nombre.value.trim(), precio: parseFloat(f.precio.value), categoria: f.categoria.value, descripcion: f.descripcion.value.trim(), requiere_salsa: f.salsa.checked, imagen };
    if (!(await api("/productos" + (id ? "/" + id : ""), id ? "PUT" : "POST", datos))) return er("No se guardó. " + ultimoError);
    await cargarCarta(); const nuevo = id || Math.max(0, ...carta.productos.filter(x => x.nombre === datos.nombre).map(x => x.id)), lista = f.lista.value.split(/[,\n]/).map(x => x.trim().replace(/[\[\]()]/g, "")).filter(Boolean), act = eleccionDe(carta.productos.find(x => x.id === nuevo) || datos), max = Math.min(lista.length || 1, Math.max(1, Number(f.max.value) || 1));
    if (nuevo && JSON.stringify([lista, lista.length ? max : 0]) !== JSON.stringify(act ? [act.lista, act.max] : [[], 0])) await ponerConfig("opciones_productos", { ...cfg("opciones_productos", {}), [nuevo]: { titulo: act ? act.titulo : "Opciones", max, lista } });
    d.close(); aviso("Producto guardado."); verAjustes();
  }); };
  if (id) $("#p-borrar", d).onclick = async () => { if (!(await preguntar("Eliminar producto", `«${p.nombre}» saldrá de la carta. Las ventas anteriores no cambian.`, "Eliminar"))) return; if (await api("/productos/" + id, "DELETE")) { d.close(); aviso("Producto eliminado."); recargarAjustes(); } else falla("No se eliminó."); };
}
function editarPersona(i) {
  const u = personal[i] || {}, roles = { mesero: "Mesero", cocina: "Cocina", caja: "Caja", multitarea: "Multitarea", admin: "Administración" };
  const d = ventana(u.usuario ? "Editar persona" : "Agregar persona", `<form class="pila" id="fu"><label class="campo"><span>Nombre</span><input name="nombre" maxlength="80" required value="${esc(u.nombre)}"></label><label class="campo"><span>Usuario para ingresar</span><input name="usuario" maxlength="60" autocapitalize="none" autocomplete="off" required value="${esc(u.usuario)}" ${u.usuario ? "readonly" : ""}></label><label class="campo"><span>${u.usuario ? "Contraseña nueva" : "Contraseña"}</span><input name="clave" type="password" minlength="6" maxlength="100" autocomplete="new-password" ${u.usuario ? "" : "required"}><small>${u.usuario ? "Déjela vacía para no cambiarla." : "Mínimo 6 caracteres."}</small></label><label class="campo"><span>Función</span><select name="rol">${Object.entries(roles).map(([k, t]) => `<option value="${k}" ${k === u.rol ? "selected" : ""}>${t}</option>`).join("")}</select></label><p class="error oculto"></p></form>`, { pie: `<button class="btn ppal ancho" form="fu">Guardar persona</button>` });
  $("form", d).onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), er = $(".error", d), mal = t => { er.textContent = t; er.classList.remove("oculto"); }; if (!u.usuario && personal.some(x => x.usuario === v.usuario.trim())) return mal("Ese usuario ya existe."); if (!v.clave) delete v.clave; ocupado($("[form=fu]", d), async () => { if (!(await api("/usuarios", "POST", v))) return mal(ultimoError); d.close(); aviso("Persona guardada."); verAjustes(); }); };
}
async function importarMenu(file) {
  try {
    await cargar("excel"); const wb = XLSX.read(await file.arrayBuffer()), filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [plano(k).trim(), v])));
    const l = filas.map(r => ({ nombre: String(r.nombre ?? r.producto ?? "").trim(), descripcion: String(r.descripcion ?? r.detalle ?? "").trim(), precio: parseFloat(String(r.precio ?? "").replace("$", "").replace(",", ".")), categoria: String(r.categoria ?? r.seccion ?? "Varios").trim() || "Varios", requiere_salsa: /^(si|s|1|true|x)$/.test(plano(r.requiere_salsa ?? r.salsa).trim()), imagen: "" })).filter(p => p.nombre && p.precio > 0);
    const ya = new Set(carta.productos.map(p => plano(p.nombre))), nuevos = l.filter(p => !ya.has(plano(p.nombre)));
    if (!nuevos.length) return aviso(l.length ? "Todos esos productos ya están en la carta." : "No encontramos productos. Use la plantilla: nombre, descripcion, precio, categoria, requiere_salsa.", { mal: true });
    if (!(await preguntar("Importar productos", `Se agregarán ${plural(nuevos.length, "producto", "productos")}.${l.length > nuevos.length ? ` ${l.length - nuevos.length} ya estaban y no se repiten.` : ""}`, "Importar"))) return;
    const sec = new Set(carta.secciones.map(s => plano(s.nombre))); let ok = 0;
    for (const p of nuevos) { if (!sec.has(plano(p.categoria))) { await api("/categorias", "POST", { nombre: p.categoria }); sec.add(plano(p.categoria)); } else p.categoria = (carta.secciones.find(s => plano(s.nombre) === plano(p.categoria)) || { nombre: p.categoria }).nombre; if (await api("/productos", "POST", p)) ok++; }
    aviso(`${plural(ok, "producto agregado", "productos agregados")}.`, { mal: ok < nuevos.length }); recargarAjustes();
  } catch (e) { aviso("No se pudo leer el archivo. " + e.message, { mal: true }); }
}
async function plantilla() { await cargar("excel"); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ nombre: "Hamburguesa Doble Especial", descripcion: "Doble carne 150g, queso cheddar y tocino", precio: 5.5, categoria: "Hamburguesas", requiere_salsa: "SI" }, { nombre: "Cola 500ml", descripcion: "Bebida personal", precio: 1.25, categoria: "Bebidas", requiere_salsa: "NO" }]), "Menu"); XLSX.writeFile(wb, "Plantilla_Menu.xlsx"); }
function cartaImpresa() {
  imprimir(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Carta</title><style>@page{size:A4;margin:12mm}body{font:12px Arial,sans-serif;color:#2A1712;margin:0}header{text-align:center;border-bottom:6px solid #FFB21A;padding-bottom:8px;margin-bottom:12px}header img{max-height:70px}h1{margin:2px 0;font-size:30px}main{columns:2;column-gap:10mm}h2{font-size:18px;color:#C1291A;margin:10px 0 4px;break-after:avoid}div{break-inside:avoid;padding:4px 0;border-bottom:1px dotted #aaa}p{display:flex;justify-content:space-between;gap:8px;margin:0;font-weight:bold;font-size:13px}small{color:#555}</style></head><body><header>${carta.config.logo_negocio ? `<img src="${esc(logo())}">` : ""}<h1>${esc(nombreLocal())}</h1></header><main>${gruposDeCarta().map(g => `<h2>${esc(g.nombre)}</h2>${g.items.map(p => `<div><p><span>${esc(p.nombre)}</span><span>${plata(p.precio)}</span></p>${p.descripcion ? `<small>${esc(p.descripcion)}</small>` : ""}</div>`).join("")}`).join("")}</main></body></html>`);
}
async function imprimirQR(n) {
  await cargar("qr"); const base = location.origin + location.pathname, caja = document.createElement("div"), l = [];
  for (let i = 1; i <= n; i++) { caja.innerHTML = ""; new QRCode(caja, { text: `${base}?mesa=${i}`, width: 420, height: 420, correctLevel: QRCode.CorrectLevel.M }); l.push(caja.querySelector("canvas").toDataURL()); }
  imprimir(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>QR de mesas</title><style>@page{size:A4;margin:10mm}body{margin:0;font-family:Arial,sans-serif;color:#2A1712;display:grid;grid-template-columns:1fr 1fr;gap:8mm}article{break-inside:avoid;text-align:center;border:1px dashed #999;border-radius:6mm;padding:6mm 4mm}article>div{border-top:8px solid #FFB21A;padding-top:4mm}.lg{max-height:50px;max-width:90px}.q{width:46mm;display:block;margin:3mm auto}h2{font-size:32px;margin:0}p{margin:0;font-weight:bold}</style></head><body>${l.map((q, i) => `<article><div>${carta.config.logo_negocio ? `<img class="lg" src="${esc(logo())}">` : `<b>${esc(nombreLocal())}</b>`}<h2>Mesa ${i + 1}</h2><img class="q" src="${q}"><p>Escanee para ver la carta y pedir</p></div></article>`).join("")}</body></html>`);
}

// ==================== ACCIONES (todos los toques pasan por aquí) ====================
const prodDe = b => carta.productos.find(p => p.id === Number(b.dataset.id));
const ACC = {
  cerrar: b => b.closest("dialog").close(), salir: async () => { if (await preguntar("Cerrar sesión", "Tendrá que ingresar otra vez con su contraseña.", "Cerrar sesión")) salir(); }, ir: b => ir(b.dataset.v), reintentar: () => refrescar(true),
  instalar: async () => { if (instalar) { instalar.prompt(); await instalar.userChoice; instalar = null; $("#instalar")?.classList.add("oculto"); } },
  abrirSeccion: b => { const n = $("#sec-" + b.dataset.i).dataset.n; history.pushState({ sec: n }, ""); irASeccion(n); }, regresar: () => { if (history.state && history.state.sec) history.back(); else irASeccion(null); },
  agregar: b => { const p = prodDe(b); if (!p) return; gruposDeOpciones(p).length ? elegirOpciones(p) : cambiarCarrito(p.nombre, Number(p.precio), 1, p.id); }, menos: b => { const p = prodDe(b); p && cambiarCarrito(p.nombre, Number(p.precio), -1, p.id); },
  linea: b => { const i = carrito[b.dataset.n]; i && cambiarCarrito(i.nombre, i.precio, Number(b.dataset.d), i.id); if (!carrito.length) $("dialog .comanda")?.closest("dialog").close(); },
  verPedido: () => { const d = ventana("Pedido", "", {}); d.innerHTML = `<div class="comanda" style="display:flex;flex-direction:column;min-height:0;flex:1"></div><button class="cerrar" data-a="cerrar" aria-label="Cerrar" style="position:absolute;top:12px;right:12px">${ico("x")}</button>`; const c = $(".comanda", d); c.innerHTML = htmlComanda(); $(".cuerpo", c).style.paddingTop = "22px"; $("footer", c).style.cssText = "padding:14px 20px max(18px,env(safe-area-inset-bottom));border-top:1px solid var(--linea);display:grid;gap:10px"; },
  mesa: b => { quien = quien === b.dataset.m ? "" : b.dataset.m; pintarPedido(-1); }, factura: () => pedirFactura(factura, v => { factura = v; pintarPedido(-1); }), enviar: b => enviarPedido(b),
  especial: () => { const d = ventana("Fuera de carta", `<form class="pila" id="fe"><label class="campo"><span>¿Qué es?</span><input name="n" maxlength="100" required></label><label class="campo"><span>Precio</span><input name="p" type="number" inputmode="decimal" step="0.01" min="0.01" max="5000" required></label></form>`, { pie: `<button class="btn ppal ancho" form="fe">Agregar al pedido</button>` }); $("form", d).onsubmit = e => { e.preventDefault(); const f = e.target; d.close(); cambiarCarrito(f.n.value.trim(), red(parseFloat(f.p.value)), 1); }; },
  seguir: () => mostrarSeguimiento(), pedirMas: () => { seccionAbierta = null; recuperarCarrito(); mostrarCliente(); scrollTo(0, 0); },
  sonido: () => { guardar("nh_sonido", !conSonido()); campana(); pintarCocina(); }, ticket: b => { const p = activos.find(x => x.id === Number(b.dataset.id)); p && imprimirTicket(p, true); }, ticketVenta: b => { const p = ventas.find(x => x.id === Number(b.dataset.id)); p && imprimirTicket(p, true); },
  listo: b => ocupado(b, async () => { const id = Number(b.dataset.id), p = activos.find(x => x.id === id); if (!(await api("/pedidos/" + id, "PUT", { estado: "listo" }))) { falla("No se marcó."); return refrescar(true); } aviso(`${quienPide(p)} listo.`, { boton: "Deshacer", dura: 7000, alTocar: async () => { if (!(await api("/pedidos/" + id, "PUT", { estado: "pendiente" }))) falla("No se pudo deshacer."); refrescar(true); } }); await refrescar(true); }),
  cobrar: b => cobrar(b.dataset.c), editar: b => editarPedido(Number(b.dataset.id)),
  rango: b => { rango.cual = b.dataset.r; verVentas(); }, pdf: b => ocupado(b, () => pdfContabilidad().catch(e => aviso(e.message, { mal: true }))),
  anularCobro: async b => { const p = ventas.find(x => x.id === Number(b.dataset.id)); if (!(await preguntar("Anular cobro", `Se restarán ${plata(p.total)} de las ventas. No se puede deshacer.`, "Anular cobro"))) return; if (await api("/pedidos/" + p.id, "PUT", { estado: "anulado" })) { aviso("Cobro anulado."); verVentas(); } else falla("No se anuló."); },
  pest: b => { pest = b.dataset.k; verAjustes(); }, producto: b => editarProducto(Number(b.dataset.id) || 0), importar: () => $("#archivo-menu").click(), plantilla: () => plantilla().catch(e => aviso(e.message, { mal: true })), cartaImpresa: () => cartaImpresa(),
  mover: b => ocupado(b, async () => { const l = seccionesOrdenadas().map(s => s.nombre), i = Number(b.dataset.i), j = i + Number(b.dataset.d); [l[i], l[j]] = [l[j], l[i]]; if (await ponerConfig("orden_secciones", l)) verAjustes(); }),
  borrarDe: async b => { const { r, id, n } = b.dataset, usa = r === "categorias" ? carta.productos.filter(p => p.categoria === n).length : 0; if (!(await preguntar(`Eliminar «${n}»`, usa ? `Tiene ${plural(usa, "producto, que pasará", "productos, que pasarán")} a «Otros».` : "Ya no se podrá elegir.", "Eliminar"))) return; (await api(`/${r}/${id}`, "DELETE")) ? recargarAjustes() : falla("No se eliminó."); },
  persona: b => editarPersona(b.dataset.i), borrarPersona: async b => { const u = personal[b.dataset.i]; if (u.usuario === sesion.user.usuario) return aviso("No puede eliminar su propio usuario.", { mal: true }); if (!(await preguntar("Eliminar persona", `${u.nombre} ya no podrá ingresar.`, "Eliminar"))) return; (await api("/usuarios/" + encodeURIComponent(u.usuario), "DELETE")) ? verAjustes() : falla("No se eliminó."); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && ACC[b.dataset.a]) ACC[b.dataset.a](b); });
document.addEventListener("input", e => {
  if (e.target.id === "buscar") pintarCarta();
  if (e.target.id === "quien") { quien = e.target.value; if (!mesaQR) $$(".mesas [aria-pressed=true]").forEach(b => b.setAttribute("aria-pressed", false)); }
  if (e.target.id === "buscar-adm") { const q = plano(e.target.value); $$("[data-g]").forEach(g => { let n = 0; $$(".renglon", g).forEach(r => { const v = r.dataset.t.includes(q); r.classList.toggle("oculto", !v); n += v; }); g.classList.toggle("oculto", !n); }); }
});
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.id === "ticket-auto") guardar("nh_ticket", t.checked);
  if (t.id === "dia" && t.value) { rango = { desde: t.value, hasta: t.value, cual: "fecha" }; verVentas(); }
  if (t.id === "archivo-menu" && t.files[0]) { const f = t.files[0]; t.value = ""; importarMenu(f); }
  if (t.dataset.agotado) { const id = Number(t.dataset.agotado), l = new Set(cfg("agotados", []).map(Number)); t.checked ? l.delete(id) : l.add(id); if (await ponerConfig("agotados", [...l])) aviso(t.checked ? "Vuelve a estar en la carta." : "Marcado como agotado."); else t.checked = !t.checked; }
});
document.addEventListener("submit", e => {
  const f = e.target;
  if (f.id === "entrar") { e.preventDefault(); ocupado($(".ppal", f), async () => { const r = await api("/login", "POST", { usuario: f.u.value.trim(), clave: f.p.value.trim() }); if (!r || !r.token) { const x = $(".error", f); x.textContent = ultimoError; x.classList.remove("oculto"); return; } sesion = { token: r.token, user: r.user }; guardar("pos_session", sesion); conocidos = null; mostrarCasa(); }); }
  if (f.dataset.nuevo) { e.preventDefault(); ocupado($(".ppal", f), async () => (await api("/" + f.dataset.nuevo, "POST", { nombre: f.n.value.trim() })) ? recargarAjustes() : falla("No se agregó.")); }
  if (f.id === "f-negocio") { e.preventDefault(); ocupado($(".ppal", f), async () => { try { if (f.logo.files[0] && !(await ponerConfig("logo_negocio", await achicar(f.logo.files[0], 400, "image/png")))) return; } catch (x) { return aviso(x.message, { mal: true }); } if (await ponerConfig("nombre_negocio", f.nombre.value.trim())) { mostrarCasa(); aviso("Negocio guardado."); } }); }
  if (f.id === "f-mesas") { e.preventDefault(); ocupado($(".ppal", f), async () => { const n = Number(f.n.value); if (await ponerConfig("num_mesas", String(n))) await imprimirQR(n).catch(x => aviso(x.message, { mal: true })); }); }
});

// ==================== ARRANQUE ====================
(async () => {
  const m = new URLSearchParams(location.search).get("mesa"); mesaQR = m ? (/^\d{1,3}$/.test(m) ? m : "qr") : null;
  const g = leer("nh_carta"); if (g && g.productos) carta = g;   // se muestra al instante lo último conocido
  if (!mesaQR) sesion = recuperarSesion();
  const abrir = () => { if (mesaQR) { recuperarCarrito(); mostrarCliente(); } else if (sesion) mostrarCasa(); else mostrarEntrada(); };
  const antes = JSON.stringify(carta), habia = carta.productos.length > 0; if (habia || !mesaQR) abrir();
  const ok = await cargarCarta();
  if (!ok && !carta.productos.length && mesaQR) { $("#app").innerHTML = `<div class="vacio" style="padding-top:28vh"><strong>No se pudo abrir la carta</strong>${esc(ultimoError)}<br><br><button class="btn" onclick="location.reload()">Intentar de nuevo</button></div>`; return; }
  if (ok && JSON.stringify(carta) !== antes) { if (mesaQR) { if (!$("dialog") && !$(".sigue") && !($("#buscar") || {}).value) (habia ? mostrarCliente : abrir)(); } else if (!sesion) { const f = $("#entrar"); if (f && !f.u.value && !f.p.value) mostrarEntrada(); } else if (vista === "Pedido" && !$("dialog")) { revisarCarrito(); verPedir(); } else if (vista === "Ajustes" && !$("dialog")) verAjustes(); $$(".casa > header img").forEach(i => i.src = logo()); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
