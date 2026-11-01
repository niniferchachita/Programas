/**
 * Backend API - New Haven POS
 * Cloudflare Worker conectado a Cloudflare D1 (DB)
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Manejo de peticiones preflight CORS
    if (method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // ==========================================
      // 1. CONFIGURACIÓN GLOBAL (Logo, Negocio)
      // ==========================================
      if (path === "/api/config") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT clave, valor FROM config").all();
          const configObj = {};
          (results || []).forEach(row => {
            configObj[row.clave] = row.valor;
          });
          return jsonResponse(configObj);
        }

        if (method === "POST") {
          const { clave, valor } = await request.json();
          await env.DB.prepare(
            "INSERT INTO config (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor"
          ).bind(clave, valor).run();
          return jsonResponse({ success: true });
        }
      }

      // ==========================================
      // 2. PRODUCTOS (CRUD COMPLETO CON PUT)
      // ==========================================
      if (path === "/api/productos") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM productos ORDER BY id DESC").all();
          return jsonResponse(results || []);
        }

        if (method === "POST") {
          const data = await request.json();
          const result = await env.DB.prepare(
            "INSERT INTO productos (nombre, descripcion, precio, categoria, requiere_salsa, imagen) VALUES (?, ?, ?, ?, ?, ?)"
          ).bind(
            data.nombre,
            data.descripcion || "",
            data.precio,
            data.categoria,
            data.requiere_salsa ? 1 : 0,
            data.imagen || ""
          ).run();
          return jsonResponse({ success: true, id: result.meta.last_row_id });
        }
      }

      // EDITAR PRODUCTO EXISTENTE: PUT /api/productos/:id
      if (path.startsWith("/api/productos/") && method === "PUT") {
        const id = path.split("/").pop();
        const data = await request.json();
        await env.DB.prepare(
          "UPDATE productos SET nombre = ?, descripcion = ?, precio = ?, categoria = ?, requiere_salsa = ?, imagen = ? WHERE id = ?"
        ).bind(
          data.nombre,
          data.descripcion || "",
          data.precio,
          data.categoria,
          data.requiere_salsa ? 1 : 0,
          data.imagen || "",
          id
        ).run();
        return jsonResponse({ success: true });
      }

      // ELIMINAR PRODUCTO: DELETE /api/productos/:id
      if (path.startsWith("/api/productos/") && method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM productos WHERE id = ?").bind(id).run();
        return jsonResponse({ success: true });
      }

      // ==========================================
      // 3. CATEGORÍAS / SECCIONES
      // ==========================================
      if (path === "/api/categorias") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM categorias ORDER BY nombre ASC").all();
          return jsonResponse(results || []);
        }

        if (method === "POST") {
          const { nombre } = await request.json();
          await env.DB.prepare("INSERT INTO categorias (nombre) VALUES (?)").bind(nombre).run();
          return jsonResponse({ success: true });
        }
      }

      if (path.startsWith("/api/categorias/") && method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM categorias WHERE id = ?").bind(id).run();
        return jsonResponse({ success: true });
      }

      // ==========================================
      // 4. SALSAS Y TÉRMINOS
      // ==========================================
      if (path === "/api/salsas") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM salsas ORDER BY nombre ASC").all();
          return jsonResponse(results || []);
        }

        if (method === "POST") {
          const { nombre } = await request.json();
          await env.DB.prepare("INSERT INTO salsas (nombre) VALUES (?)").bind(nombre).run();
          return jsonResponse({ success: true });
        }
      }

      if (path.startsWith("/api/salsas/") && method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM salsas WHERE id = ?").bind(id).run();
        return jsonResponse({ success: true });
      }

      // ==========================================
      // 5. USUARIOS Y PERMISOS
      // ==========================================
      if (path === "/api/usuarios") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT usuario, nombre, rol, clave FROM usuarios").all();
          return jsonResponse(results || []);
        }

        if (method === "POST") {
          const { usuario, clave, nombre, rol } = await request.json();
          await env.DB.prepare(
            "INSERT INTO usuarios (usuario, clave, nombre, rol) VALUES (?, ?, ?, ?) ON CONFLICT(usuario) DO UPDATE SET clave = excluded.clave, nombre = excluded.nombre, rol = excluded.rol"
          ).bind(usuario, clave, nombre, rol).run();
          return jsonResponse({ success: true });
        }
      }

      if (path.startsWith("/api/usuarios/") && method === "DELETE") {
        const username = decodeURIComponent(path.split("/").pop());
        await env.DB.prepare("DELETE FROM usuarios WHERE usuario = ?").bind(username).run();
        return jsonResponse({ success: true });
      }

      // ==========================================
      // 6. PEDIDOS Y COBROS (CRUD COMPLETO)
      // ==========================================
      if (path === "/api/pedidos") {
        if (method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM pedidos ORDER BY id DESC").all();
          return jsonResponse(results || []);
        }

        if (method === "POST") {
          const d = await request.json();
          const result = await env.DB.prepare(
            "INSERT INTO pedidos (cliente, fact_ruc, fact_razon, fact_dir, fact_phone, fact_email, items, total, estado, mesero, metodo_pago, fecha_hora) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
          ).bind(
            d.cliente,
            d.fact_ruc || "Consumidor Final",
            d.fact_razon || d.cliente,
            d.fact_dir || "N/A",
            d.fact_phone || "N/A",
            d.fact_email || "N/A",
            d.items,
            d.total,
            d.estado || "pendiente",
            d.mesero || "Sistema",
            d.metodo_pago || "Efectivo",
            d.fecha_hora
          ).run();
          return jsonResponse({ success: true, id: result.meta.last_row_id });
        }
      }

      // ACTUALIZAR ESTADO O ITEMS DEL PEDIDO: PUT /api/pedidos/:id
      if (path.startsWith("/api/pedidos/") && method === "PUT") {
        const id = path.split("/").pop();
        const data = await request.json();

        // Caso 1: Actualización de items y monto total desde la edición previa al cobro
        if (data.items !== undefined && data.total !== undefined) {
          await env.DB.prepare(
            "UPDATE pedidos SET items = ?, total = ? WHERE id = ?"
          ).bind(data.items, data.total, id).run();
          return jsonResponse({ success: true });
        }

        // Caso 2: Procesar cobro con método de pago
        if (data.estado === "cobrado" && data.metodo_pago) {
          await env.DB.prepare(
            "UPDATE pedidos SET estado = ?, metodo_pago = ? WHERE id = ?"
          ).bind(data.estado, data.metodo_pago, id).run();
          return jsonResponse({ success: true });
        }

        // Caso 3: Cambios de estado (listo, pendiente, anulado)
        if (data.estado) {
          await env.DB.prepare("UPDATE pedidos SET estado = ? WHERE id = ?").bind(data.estado, id).run();
          return jsonResponse({ success: true });
        }

        return jsonResponse({ error: "Datos de actualización no válidos" }, 400);
      }

      return jsonResponse({ error: "Ruta no encontrada" }, 404);
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  },
};