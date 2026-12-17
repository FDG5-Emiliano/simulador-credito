import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "solicitudes-v2-privado";
const TRISAL = "22cb6baf-0292-4ee3-80cd-3dc8f1fdfe37";
const MAX_BYTES = 15 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTH = { persistSession: false, autoRefreshToken: false };

function reconocerFormato(bytes, mime) {
  switch (mime) {
    case "application/pdf":
      return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
    case "image/jpeg":
      return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    case "image/png":
      return bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "image/webp":
      return bytes.subarray(0, 4).toString("ascii") === "RIFF"
        && bytes.subarray(8, 12).toString("ascii") === "WEBP";
    default:
      return false;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  const error = (status, codigo) =>
    res.status(status).json({ ok: false, error: codigo });

  if (req.method !== "POST") {
    return error(405, "INVALID_OPERATION");
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !secret || !publicKey || publicKey === secret) {
    return error(503, "SERVER_CONFIGURATION_REQUIRED");
  }

  const token = String(req.headers.authorization || "").match(/^Bearer (\S+)$/i)?.[1];

  if (!token) {
    return error(401, "SESSION_REQUIRED");
  }

  const { aplicacion_id: aplicacion, accion, datos = {} } = req.body || {};

  if (
    typeof aplicacion !== "string" ||
    !UUID.test(aplicacion) ||
    !datos ||
    typeof datos !== "object" ||
    Array.isArray(datos)
  ) {
    return error(400, "INVALID_PAYLOAD");
  }

  try {
    const admin = createClient(url, secret, { auth: AUTH });
    const { data: identidad, error: errorAuth } = await admin.auth.getUser(token);

    if (errorAuth || !identidad?.user?.id) {
      return error(401, "SESSION_REQUIRED");
    }

    const cliente = createClient(url, publicKey, {
      auth: AUTH,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const consultar = async (operacion, args) => {
      const { data, error: errorRpc } = await cliente.rpc(
        "trisal_documento_web_v2",
        {
          p_app: aplicacion,
          p_accion: operacion,
          p_datos: args,
        }
      );

      if (errorRpc) throw errorRpc;
      if (!data?.ok) throw new Error("DOCUMENT_OPERATION_FAILED");
      return data;
    };

    if (accion === "LISTAR") {
      return res.status(200).json(await consultar("LISTAR", {}));
    }

    const autorizando = accion === "AUTORIZAR";

    if (!autorizando && accion !== "CONFIRMAR" && accion !== "ABRIR") {
      return error(400, "INVALID_OPERATION");
    }

    if (
      !autorizando &&
      (typeof datos.archivo_id !== "string" || !UUID.test(datos.archivo_id))
    ) {
      return error(400, "INVALID_DOCUMENT");
    }

    const archivo = await consultar(autorizando ? "AUTORIZAR" : "ARCHIVO", datos);
    const archivoId = autorizando ? archivo.archivo_id : datos.archivo_id;
    const rutaEsperada = `${TRISAL}/${aplicacion.toLowerCase()}/${archivoId.toLowerCase()}`;

    if (archivo.ruta !== rutaEsperada) {
      return error(403, "INVALID_STORAGE_PATH");
    }

    const storage = admin.storage.from(BUCKET);

    if (autorizando) {
      const { data, error: errorStorage } = await storage.createSignedUploadUrl(
        archivo.ruta,
        { upsert: false }
      );

      if (errorStorage || !data?.token) {
        return error(503, "UPLOAD_TOKEN_REQUIRED");
      }

      return res.status(200).json({
        ok: true,
        bucket: BUCKET,
        path: archivo.ruta,
        token: data.token,
        archivo_id: archivoId,
      });
    }

    if (accion === "ABRIR") {
      if (archivo.estado !== "GUARDADO") {
        return error(409, "DOCUMENT_NOT_AVAILABLE");
      }

      const { data, error: errorStorage } = await storage.createSignedUrl(
        archivo.ruta,
        60
      );

      if (errorStorage || !data?.signedUrl) {
        return error(503, "DOCUMENT_NOT_AVAILABLE");
      }

      return res.status(200).json({ ok: true, url: data.signedUrl });
    }

    if (archivo.estado === "GUARDADO") {
      return res.status(200).json({ ok: true, archivo_id: archivoId });
    }

    if (archivo.estado !== "PENDIENTE") {
      return error(409, "DOCUMENT_NOT_AVAILABLE");
    }

    const esperado = Number(archivo.bytes);

    if (!Number.isSafeInteger(esperado) || esperado < 1 || esperado > MAX_BYTES) {
      return error(409, "DOCUMENT_SIZE_MISMATCH");
    }

    const { data: objeto, error: errorStorage } = await storage.download(archivo.ruta);

    if (errorStorage || !objeto) {
      return error(409, "DOCUMENT_NOT_AVAILABLE");
    }

    if (objeto.size !== esperado) {
      return error(409, "DOCUMENT_SIZE_MISMATCH");
    }

    const bytes = Buffer.from(await objeto.arrayBuffer());

    if (!reconocerFormato(bytes, archivo.mime)) {
      return error(409, "INVALID_DOCUMENT_CONTENT");
    }

    const { data, error: errorConfirmacion } = await admin.rpc(
      "trisal_confirmar_documento_web_v2",
      {
        p_actor: identidad.user.id,
        p_app: aplicacion,
        p_archivo: archivoId,
        p_sha256: createHash("sha256").update(bytes).digest("hex"),
        p_bytes: bytes.length,
      }
    );

    if (errorConfirmacion) throw errorConfirmacion;
    if (!data?.ok) return error(409, "DOCUMENT_NOT_CONFIRMED");

    return res.status(200).json(data);
  } catch (e) {
    console.error("TRISAL_DOCUMENTO_WEB", { code: e?.code });

    if (e?.code === "42501") {
      return error(403, "DOCUMENT_NOT_AVAILABLE");
    }

    if (e?.message === "INVALID_DOCUMENT" || e?.code === "22P02") {
      return error(400, "INVALID_DOCUMENT");
    }

    return error(503, "DOCUMENT_OPERATION_FAILED");
  }
}