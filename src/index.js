// New Haven POS - API (Cloudflare Worker + D1)
// Seguridad: login con token firmado, permisos por rol, claves con hash (PBKDF2).
// Las rutas públicas son solo las que necesita el cliente que escanea el QR (ver carta y enviar pedido).

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" }
  });
}

const ROLES = ["admin", "mesero", "caja", "cocina", "multitarea"];
const PUEDE_COBRAR = ["admin", "caja", "multitarea"];
const PUEDE_COCINA = ["admin", "cocina", "multitarea"];
const ESTADOS = ["pendiente", "listo", "cobrado", "anulado"];
const METODOS = ["Efectivo", "Transf. Banco de Loja", "Transf. Banco Pichincha"];
const DURACION_TOKEN_MS = 12 * 60 * 60 * 1000;

// ---------- utilidades de cifrado ----------
const enc = new TextEncoder();
const b64u = (buf) => {
  let s = "";
  new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64uDec = (str) => {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
function igual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function derivar(clave, saltBytes) {
  const key = await crypto.subtle.importKey("raw", enc.encode(clave), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: 100000 }, key, 256);
  return b64u(bits);
}
async function hashClave(clave) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return "pbkdf2$" + b64u(salt) + "$" + (await derivar(clave, salt));
}
async function claveCorrecta(guardada, clave) {
  if (typeof guardada === "string" && guardada.startsWith("pbkdf2$")) {
    const [, salt, h] = guardada.split("$");
    return igual(await derivar(clave, b64uDec(salt)), h);
  }
  return igual(guardada ?? "", clave); // clave antigua en texto plano: se actualiza al iniciar sesión
}

async function secretoFirma(env) {
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  const fila = await env.DB.prepare("SELECT valor FROM config WHERE clave = '_auth_secret'").first();
  if (fila && fila.valor) return fila.valor;
  const nuevo = b64u(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT OR IGNORE INTO config (clave, valor) VALUES ('_auth_secret', ?)").bind(nuevo).run();
  const fila2 = await env.DB.prepare("SELECT valor FROM config WHERE clave = '_auth_secret'").first();
  return fila2.valor;
}
async function firmar(env, texto) {
  const key = await crypto.subtle.importKey("raw", enc.encode(await secretoFirma(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(texto)));
}
async function crearToken(env, u) {
  const payload = b64u(enc.encode(JSON.stringify({ u: u.usuario, n: u.nombre, r: u.rol, exp: Date.now() + DURACION_TOKEN_MS })));
  return payload + "." + (await firmar(env, payload));
}
// Devuelve {usuario, nombre, rol} o null. Además verifica que el usuario siga existiendo y conserve su rol.
async function usuarioDeRequest(request, env) {
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  const [payload, firma] = h.slice(7).split(".");
  if (!payload || !firma) return null;
  try {
    if (!igual(await firmar(env, payload), firma)) return null;
    const d = JSON.parse(new TextDecoder().decode(b64uDec(payload)));
    if (!d.exp || d.exp < Date.now()) return null;
    const fila = await env.DB.prepare("SELECT usuario, nombre, rol FROM usuarios WHERE usuario = ?").bind(d.u).first();
    if (!fila) return null;
    return fila;
  } catch (e) {
    return null;
  }
}

// ---------- utilidades de datos ----------
// Hora de Ecuador (UTC-5, sin horario de verano) con formato "AAAA-MM-DD HH:MM:SS"
function ahoraEcuador() {
  return new Date(Date.now() - 5 * 3600 * 1000).toISOString().replace("T", " ").substring(0, 19);
}
const texto = (v, max, def = "") => {
  if (v === undefined || v === null) return def;
  const s = String(v).trim().slice(0, max);
  return s || def;
};
function itemsValidos(raw) {
  let arr;
  try { arr = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { return null; }
  if (!Array.isArray(arr) || arr.length > 100) return null;
  const limpio = [];
  for (const it of arr) {
    const cantidad = Math.floor(Number(it?.cantidad) || 1);
    const precio = Number(it?.precio);
    const nombre = texto(it?.nombre, 200);
    if (!nombre || !isFinite(precio) || precio < 0 || precio > 5000 || cantidad < 1 || cantidad > 200) return null;
    const id = Number(it?.id);
    limpio.push({ nombre, precio: Math.round(precio * 100) / 100, cantidad, ...(Number.isInteger(id) && id > 0 ? { id } : {}) });
  }
  return limpio;
}
// Pedido de un cliente por QR: el precio lo pone la carta, no el celular del cliente
async function preciosDeCarta(env, items) {
  const { results } = await env.DB.prepare("SELECT id, nombre, precio FROM productos").all();
  const fila = await env.DB.prepare("SELECT valor FROM config WHERE clave = 'agotados'").first();
  let agotados = [];
  try { agotados = JSON.parse((fila && fila.valor) || "[]").map(Number); } catch (e) {}
  // El nombre puede traer opciones al final: "Classic Burger [BBQ] (sin cebolla)"
  const coincide = (p, it) => it.nombre === p.nombre || it.nombre.startsWith(p.nombre + " [");
  for (const it of items) {
    const prod = (results || []).filter((p) => (!it.id || p.id === it.id) && coincide(p, it)).sort((a, b) => b.nombre.length - a.nombre.length)[0];
    if (!prod) return "Un producto cambió en la carta. Actualiza la página y vuelve a pedirlo.";
    if (agotados.includes(prod.id)) return prod.nombre + " se agotó. Quítalo del pedido para continuar.";
    it.precio = Math.round(Number(prod.precio) * 100) / 100;
  }
  return null;
}
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const totalDe = (items) => Math.round(items.reduce((a, i) => a + i.precio * i.cantidad, 0) * 100) / 100;
const idDe = (path) => decodeURIComponent(path.split("/")[3] || "");

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    const method = request.method;

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    try {
      const user = await usuarioDeRequest(request, env); // null si no inició sesión
      const exige = (...roles) => {
        if (!user) return json({ error: "Sesión requerida" }, 401);
        if (roles.length && !roles.includes(user.rol)) return json({ error: "No tienes permiso para esto" }, 403);
        return null;
      };
      let bloqueo;

      // ========== LOGIN ==========
      if (path === "/api/login" && method === "POST") {
        const b = await request.json().catch(() => ({}));
        const usuario = texto(b.usuario, 60);
        const clave = texto(b.clave, 100);
        const fila = usuario ? await env.DB.prepare("SELECT usuario, clave, nombre, rol FROM usuarios WHERE usuario = ?").bind(usuario).first() : null;
        if (!fila || !(await claveCorrecta(fila.clave, clave))) {
          await new Promise((r) => setTimeout(r, 600)); // frena intentos masivos
          return json({ error: "Usuario o contraseña incorrectos" }, 401);
        }
        if (!String(fila.clave).startsWith("pbkdf2$")) {
          await env.DB.prepare("UPDATE usuarios SET clave = ? WHERE usuario = ?").bind(await hashClave(clave), fila.usuario).run();
        }
        const pub = { usuario: fila.usuario, nombre: fila.nombre, rol: fila.rol };
        return json({ success: true, token: await crearToken(env, pub), user: pub });
      }

      // ========== PEDIDOS ==========
      if (path === "/api/pedidos" && method === "GET") {
        if ((bloqueo = exige())) return bloqueo;
        // ?activos=1 -> solo cocina y caja; ?desde=&hasta= -> reportes por fechas
        const desde = url.searchParams.get("desde") || "", hasta = url.searchParams.get("hasta") || "";
        let q;
        if (url.searchParams.get("activos") === "1") q = env.DB.prepare("SELECT * FROM pedidos WHERE estado IN ('pendiente', 'listo') ORDER BY id DESC");
        else if (ES_FECHA.test(desde) && ES_FECHA.test(hasta)) q = env.DB.prepare("SELECT * FROM pedidos WHERE fecha_hora >= ? AND fecha_hora <= ? ORDER BY id DESC").bind(desde, hasta + " 23:59:59");
        else q = env.DB.prepare("SELECT * FROM pedidos ORDER BY id DESC");
        const { results } = await q.all();
        return json(results || []);
      }

      // Público: el cliente ve cómo va su pedido. El código va firmado, así nadie puede mirar pedidos ajenos.
      if (path.startsWith("/api/seguimiento/") && method === "GET") {
        const [id, firma] = idDe(path).split(".");
        if (!id || !firma || !igual((await firmar(env, "pedido:" + id)).slice(0, 22), firma)) return json({ error: "Pedido no encontrado" }, 404);
        const p = await env.DB.prepare("SELECT id, estado, total, fecha_hora FROM pedidos WHERE id = ?").bind(id).first();
        return p ? json(p) : json({ error: "Pedido no encontrado" }, 404);
      }

      if (path === "/api/pedidos" && method === "POST") {
        // Público: lo usa el cliente que escanea el QR. Se fuerzan estado, forma de pago, hora y total.
        const b = await request.json().catch(() => ({}));
        const items = itemsValidos(b.items);
        if (!items || !items.length) return json({ error: "Pedido sin productos válidos" }, 400);
        if (!user) {
          const problema = await preciosDeCarta(env, items);
          if (problema) return json({ error: problema }, 409);
        }
        const total = totalDe(items);
        if (total > 5000) return json({ error: "Monto demasiado alto" }, 400);
        const cliente = texto(b.cliente, 80, "Cliente General");
        const mesero = user ? user.nombre : "📱 Cliente QR";
        const res = await env.DB.prepare(
          `INSERT INTO pedidos (cliente, fact_ruc, fact_razon, fact_dir, fact_phone, fact_email, items, total, estado, mesero, metodo_pago, fecha_hora)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, 'Efectivo', ?)`
        ).bind(
          cliente,
          texto(b.fact_ruc, 20, "Consumidor Final"),
          texto(b.fact_razon, 120, cliente),
          texto(b.fact_dir, 160, "N/A"),
          texto(b.fact_phone, 30, "N/A"),
          texto(b.fact_email, 120, "N/A"),
          JSON.stringify(items),
          total,
          mesero,
          ahoraEcuador()
        ).run();
        const id = res.meta?.last_row_id;
        return json({ success: true, id, total, fecha_hora: ahoraEcuador(), seguimiento: id + "." + (await firmar(env, "pedido:" + id)).slice(0, 22) });
      }

      if (path.startsWith("/api/pedidos/") && method === "DELETE") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        await env.DB.prepare("DELETE FROM pedidos WHERE id = ?").bind(idDe(path)).run();
        return json({ success: true });
      }

      if (path.startsWith("/api/pedidos/") && method === "PUT") {
        if ((bloqueo = exige())) return bloqueo;
        const id = idDe(path);
        const b = await request.json().catch(() => ({}));
        const actual = await env.DB.prepare("SELECT estado FROM pedidos WHERE id = ?").bind(id).first();
        if (!actual) return json({ error: "Pedido no encontrado" }, 404);

        // Editar productos (solo mientras no esté cobrado/anulado)
        if (b.items !== undefined) {
          if (!PUEDE_COBRAR.includes(user.rol)) return json({ error: "No tienes permiso para esto" }, 403);
          if (actual.estado === "cobrado" || actual.estado === "anulado") return json({ error: "El pedido ya está cerrado" }, 409);
          const items = itemsValidos(b.items);
          if (!items) return json({ error: "Productos no válidos" }, 400);
          await env.DB.prepare("UPDATE pedidos SET items = ?, total = ? WHERE id = ?").bind(JSON.stringify(items), totalDe(items), id).run();
          return json({ success: true, total: totalDe(items) });
        }

        if (b.estado) {
          if (!ESTADOS.includes(b.estado)) return json({ error: "Estado no válido" }, 400);
          if (b.estado === "listo") {
            if (!PUEDE_COCINA.includes(user.rol)) return json({ error: "No tienes permiso para esto" }, 403);
            if (actual.estado !== "pendiente") return json({ error: "El pedido ya no está pendiente" }, 409);
          } else if (b.estado === "pendiente") {
            // Deshacer un "listo" marcado por error
            if (!PUEDE_COCINA.includes(user.rol) && !PUEDE_COBRAR.includes(user.rol)) return json({ error: "No tienes permiso para esto" }, 403);
            if (actual.estado !== "listo") return json({ error: "Este pedido ya no se puede devolver a cocina" }, 409);
          } else if (!PUEDE_COBRAR.includes(user.rol)) {
            return json({ error: "No tienes permiso para esto" }, 403);
          }
          if (b.estado === "cobrado") {
            if (actual.estado === "cobrado") return json({ error: "Este pedido ya fue cobrado" }, 409);
            if (actual.estado === "anulado") return json({ error: "Este pedido está anulado" }, 409);
            const metodo = METODOS.includes(b.metodo_pago) ? b.metodo_pago : "Efectivo";
            // Los datos de factura también se pueden tomar al momento de cobrar
            if (texto(b.fact_ruc, 20) && texto(b.fact_razon, 120)) {
              await env.DB.prepare("UPDATE pedidos SET estado = 'cobrado', metodo_pago = ?, fact_ruc = ?, fact_razon = ?, fact_dir = ?, fact_phone = ?, fact_email = ? WHERE id = ?")
                .bind(metodo, texto(b.fact_ruc, 20), texto(b.fact_razon, 120), texto(b.fact_dir, 160, "N/A"), texto(b.fact_phone, 30, "N/A"), texto(b.fact_email, 120, "N/A"), id).run();
              return json({ success: true });
            }
            await env.DB.prepare("UPDATE pedidos SET estado = 'cobrado', metodo_pago = ? WHERE id = ?").bind(metodo, id).run();
            return json({ success: true });
          }
          await env.DB.prepare("UPDATE pedidos SET estado = ? WHERE id = ?").bind(b.estado, id).run();
          return json({ success: true });
        }
        return json({ error: "Sin datos para actualizar" }, 400);
      }

      // ========== USUARIOS (solo administrador) ==========
      if (path === "/api/usuarios" && method === "GET") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const { results } = await env.DB.prepare("SELECT usuario, nombre, rol FROM usuarios ORDER BY usuario").all();
        return json(results || []);
      }

      if (path === "/api/usuarios" && method === "POST") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const b = await request.json().catch(() => ({}));
        const u = texto(b.usuario, 60);
        if (!u) return json({ error: "Usuario requerido" }, 400);
        const n = texto(b.nombre, 80, u);
        const r = texto(b.rol, 20, "mesero").toLowerCase();
        if (!ROLES.includes(r)) return json({ error: "Rol no válido" }, 400);
        const existente = await env.DB.prepare("SELECT rol FROM usuarios WHERE usuario = ?").bind(u).first();
        if (existente && existente.rol === "admin" && r !== "admin") {
          const { results } = await env.DB.prepare("SELECT usuario FROM usuarios WHERE rol = 'admin'").all();
          if ((results || []).length <= 1) return json({ error: "Debe quedar al menos un administrador" }, 400);
        }
        const clave = texto(b.clave, 100);
        if (clave) {
          if (clave.length < 4) return json({ error: "La clave debe tener al menos 4 caracteres" }, 400);
          await env.DB.prepare(
            `INSERT INTO usuarios (usuario, clave, nombre, rol) VALUES (?, ?, ?, ?)
             ON CONFLICT(usuario) DO UPDATE SET clave = excluded.clave, nombre = excluded.nombre, rol = excluded.rol`
          ).bind(u, await hashClave(clave), n, r).run();
        } else {
          if (!existente) return json({ error: "Clave requerida para un usuario nuevo" }, 400);
          await env.DB.prepare("UPDATE usuarios SET nombre = ?, rol = ? WHERE usuario = ?").bind(n, r, u).run();
        }
        return json({ success: true });
      }

      if (path.startsWith("/api/usuarios/") && method === "DELETE") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const nombre = idDe(path);
        const fila = await env.DB.prepare("SELECT rol FROM usuarios WHERE usuario = ?").bind(nombre).first();
        if (fila && fila.rol === "admin") {
          const { results } = await env.DB.prepare("SELECT usuario FROM usuarios WHERE rol = 'admin'").all();
          if ((results || []).length <= 1) return json({ error: "No puedes eliminar al único administrador" }, 400);
        }
        await env.DB.prepare("DELETE FROM usuarios WHERE usuario = ?").bind(nombre).run();
        return json({ success: true });
      }

      // ========== PRODUCTOS (lectura pública, cambios solo admin) ==========
      if (path === "/api/productos" && method === "GET") {
        const { results } = await env.DB.prepare("SELECT * FROM productos ORDER BY nombre ASC").all();
        return json(results || []);
      }
      if (path === "/api/productos" && method === "POST") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const b = await request.json().catch(() => ({}));
        const precio = Number(b.precio);
        if (!texto(b.nombre, 120) || !isFinite(precio) || precio <= 0) return json({ error: "Nombre y precio válidos requeridos" }, 400);
        await env.DB.prepare(
          "INSERT INTO productos (nombre, descripcion, precio, categoria, requiere_salsa, imagen) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(texto(b.nombre, 120), texto(b.descripcion, 300), precio, texto(b.categoria, 60, "Varios"), b.requiere_salsa ? 1 : 0, b.imagen || "").run();
        return json({ success: true });
      }
      if (path.startsWith("/api/productos/") && method === "PUT") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const b = await request.json().catch(() => ({}));
        const precio = Number(b.precio);
        if (!texto(b.nombre, 120) || !isFinite(precio) || precio <= 0) return json({ error: "Nombre y precio válidos requeridos" }, 400);
        await env.DB.prepare(
          "UPDATE productos SET nombre = ?, descripcion = ?, precio = ?, categoria = ?, requiere_salsa = ?, imagen = ? WHERE id = ?"
        ).bind(texto(b.nombre, 120), texto(b.descripcion, 300), precio, texto(b.categoria, 60, "Varios"), b.requiere_salsa ? 1 : 0, b.imagen || "", idDe(path)).run();
        return json({ success: true });
      }
      if (path.startsWith("/api/productos/") && method === "DELETE") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        await env.DB.prepare("DELETE FROM productos WHERE id = ?").bind(idDe(path)).run();
        return json({ success: true });
      }

      // ========== CATEGORÍAS Y SALSAS ==========
      for (const [ruta, tabla] of [["categorias", "categorias"], ["salsas", "salsas"]]) {
        if (path === "/api/" + ruta && method === "GET") {
          const { results } = await env.DB.prepare(`SELECT * FROM ${tabla} ORDER BY nombre ASC`).all();
          return json(results || []);
        }
        if (path === "/api/" + ruta && method === "POST") {
          if ((bloqueo = exige("admin"))) return bloqueo;
          const b = await request.json().catch(() => ({}));
          const nombre = texto(b.nombre, 60);
          if (!nombre) return json({ error: "Nombre requerido" }, 400);
          await env.DB.prepare(`INSERT OR IGNORE INTO ${tabla} (nombre) VALUES (?)`).bind(nombre).run();
          return json({ success: true });
        }
        if (path.startsWith("/api/" + ruta + "/") && method === "DELETE") {
          if ((bloqueo = exige("admin"))) return bloqueo;
          await env.DB.prepare(`DELETE FROM ${tabla} WHERE id = ?`).bind(idDe(path)).run();
          return json({ success: true });
        }
      }

      // ========== CONFIG (lectura pública, cambios solo admin) ==========
      if (path === "/api/config" && method === "GET") {
        const { results } = await env.DB.prepare("SELECT clave, valor FROM config WHERE clave NOT LIKE '\\_%' ESCAPE '\\'").all();
        const mapa = {};
        (results || []).forEach((r) => { mapa[r.clave] = r.valor; });
        return json(mapa);
      }
      if (path === "/api/config" && method === "POST") {
        if ((bloqueo = exige("admin"))) return bloqueo;
        const b = await request.json().catch(() => ({}));
        const clave = texto(b.clave, 60);
        if (!clave || clave.startsWith("_")) return json({ error: "Clave de configuración no válida" }, 400);
        await env.DB.prepare(
          "INSERT INTO config (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor"
        ).bind(clave, b.valor ?? "").run();
        return json({ success: true });
      }

      return json({ error: "Ruta no encontrada" }, 404);
    } catch (err) {
      return json({ error: "Error interno" }, 500);
    }
  }
};
