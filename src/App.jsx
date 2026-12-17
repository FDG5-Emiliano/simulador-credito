import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import PagoMercadoPago from "./components/PagoMercadoPago";

/* =========================================================
   CONFIGURACIÓN DEL FLUJO
========================================================= */

const PASOS = [
  {
    numero: 1,
    nombre: "Simula",
    pantallaBase: "simulacion",
  },
  {
    numero: 2,
    nombre: "Solicitud",
    pantallaBase: "tipoPersona",
  },
  {
    numero: 3,
    nombre: "Garantía",
    pantallaBase: "tipoCredito",
  },
  {
    numero: 4,
    nombre: "Revisión",
    pantallaBase: "revision",
  },
  {
    numero: 5,
    nombre: "Oferta",
    pantallaBase: "oferta",
  },
  {
    numero: 6,
    nombre: "Firma",
    pantallaBase: "cuentaBanco",
  },
];

const PASO_POR_PANTALLA = {
  simulacion: 1,

  tipoPersona: 2,
  registro: 2,
  loginCliente: 2,
  confirmarCorreo: 2,
  consentimientos: 2,
  datosSolicitante: 2,
  pep: 2,
  documentosIdentidad: 2,
  domicilio: 2,
  ingresos: 2,
  documentosFinancieros: 2,
  solicitud: 2,

  revision: 3,
  enRevision: 3,

  garantia: 4,
  obligado: 4,

  oferta: 5,

  cuentaBanco: 6,
  contratos: 6,
  firma: 6,
  tesoreriaCliente: 6,
  dispersado: 6,
  creditoActivo: 6,
};

const PANTALLAS_PUBLICAS = [
  "inicio",
  "producto",
  "comoFunciona",
  "une",
  "normatividad",
  "buro",
  "privacidad",
];

const ESTADOS_ENVIADOS = [
  "SUBMITTED",
  "DOCUMENT_REVIEW",
  "IN_ANALYSIS",
  "INFORMATION_REQUESTED",
  "CREDIT_COMMITTEE",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "CONTRACTING",
  "READY_TO_DISBURSE",
  "SIGNED",
  "DISBURSED",
];

const ESTADOS_SOLICITUD_VIVA = [
  "DRAFT",
  "SUBMITTED",
  "DOCUMENT_REVIEW",
  "IN_ANALYSIS",
  "INFORMATION_REQUESTED",
  "CREDIT_COMMITTEE",
  "IN_REVIEW",
  "APPROVED",
  "CONTRACTING",
  "READY_TO_DISBURSE",
  "SIGNED",
];

const DOCUMENTOS_BUCKET = "documentos-solicitudes";

// Formulario actual: reglas configuradas desde Operaciones por SOFOM y persona.
// Los requisitos esenciales de identidad y crédito no se pueden ocultar aquí.
const RequisitosPortalContext = createContext({ reglas: null });
const CAMPOS_MINIMOS = new Set([
  'nombre', 'apellidoPaterno', 'rfc', 'razonSocial', 'rfcEmpresa',
  'montoSolicitado', 'plazoSolicitado', 'correo', 'celular', 'password'
]);
function reglaPortal(reglas, campo, obligatorioBase = false) {
  if (!campo || !reglas || !Object.prototype.hasOwnProperty.call(reglas,campo))
    return obligatorioBase ? 'OBLIGATORIO' : 'OPCIONAL';
  if (CAMPOS_MINIMOS.has(campo)) return 'OBLIGATORIO';
  const item = reglas[campo];
  if (item.visible === false) return 'OCULTO';
  return item.obligatorio === true ? 'OBLIGATORIO' : 'OPCIONAL';
}
function tituloSegunRegla(titulo, modo) {
  const limpio = titulo.replace(/\s*\*\s*$/, '').trim();
  return modo === 'OBLIGATORIO' ? `${limpio} *` : limpio;
}


/* =========================================================
   APP
========================================================= */

function formatearMontoInput(valor) {
  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return "";
  }

  const limpio = String(valor)
    .replace(/[^\d]/g, "");

  if (!limpio) {
    return "";
  }

  return Number(limpio).toLocaleString(
    "en-US"
  );
}

function limpiarMontoInput(valor) {
  return String(valor || "")
    .replace(/[^\d]/g, "");
}


function validarCondicionesProducto(producto, datos) {
  if (!producto) return "Selecciona un producto de crédito disponible.";
  const monto = Number(datos.montoSolicitado);
  const plazo = Number(datos.plazoSolicitado);
  if (!Number.isFinite(monto) || monto < producto.monto_minimo || monto > producto.monto_maximo) {
    return "Ingresa un monto dentro del rango del producto.";
  }
  if (!Number.isInteger(plazo) || plazo < producto.plazo_minimo || plazo > producto.plazo_maximo) {
    return "Selecciona un plazo dentro del rango del producto.";
  }
  return "";
}

function identidadMinimaCompleta(datos) {
  if (datos?.tipoPersona === "fisica") {
    return Boolean(String(datos.nombre || "").trim() &&
      String(datos.apellidoPaterno || "").trim());
  }
  if (datos?.tipoPersona === "moral") {
    return Boolean(String(datos.razonSocial || "").trim() &&
      String(datos.rfcEmpresa || "").trim());
  }
  return false;
}

export default function App() {

const [pantalla, setPantalla] = useState(() => {
  const recuperando =
    sessionStorage.getItem(
      "trisal_recuperando_password"
    ) === "1";
  return recuperando ? "loginCliente" : "inicio";
});

  const [menuMovil, setMenuMovil] = useState(false);
  const [legalAbierto, setLegalAbierto] = useState(false);

  const [usuario, setUsuario] = useState(null);
  const [productosWeb, setProductosWeb] = useState([]);
  const [estadoCatalogo, setEstadoCatalogo] = useState("cargando");
  const [intentoCatalogo, setIntentoCatalogo] = useState(0);

  useEffect(() => {
    if (pantalla !== "simulacion") return undefined;
    let vigente = true;
    setEstadoCatalogo("cargando");
    supabase.rpc("trisal_listar_productos_web").then(({ data, error }) => {
      if (!vigente) return;
      if (error || !Array.isArray(data)) {
        setEstadoCatalogo("error");
        return;
      }
      setProductosWeb([...data].sort((a, b) => a.nombre.localeCompare(b.nombre, "es-MX")));
      setEstadoCatalogo("listo");
    }, () => {
      if (vigente) setEstadoCatalogo("error");
    });
    return () => { vigente = false; };
  }, [pantalla, intentoCatalogo]);

const recuperacionActivaRef = useRef(
  sessionStorage.getItem("trisal_recuperando_password") === "1"
);

const [recuperacionActiva, setRecuperacionActiva] =
  useState(
    () =>
      sessionStorage.getItem("trisal_recuperando_password") === "1"
  );

function cambiarEstadoRecuperacion(activa) {
  recuperacionActivaRef.current = activa;
  setRecuperacionActiva(activa);

  if (activa) {
    sessionStorage.setItem(
      "trisal_recuperando_password",
      "1"
    );
  } else {
    sessionStorage.removeItem(
      "trisal_recuperando_password"
    );
  }
}

  const [
  perfilUsuario,
  setPerfilUsuario,
] = useState(null);

  const [cargandoSesion, setCargandoSesion] = useState(true);

  const [solicitudId, setSolicitudId] = useState(null);
  const [folio, setFolio] = useState("");

  const [estadoSolicitud, setEstadoSolicitud] = useState("DRAFT");

const [requiereGarantia, setRequiereGarantia] =
  useState(null);

const [tipoGarantiaSolicitada, setTipoGarantiaSolicitada] =
  useState("");

const [garantiaSolicitadaEn, setGarantiaSolicitadaEn] =
  useState(null);

  const [pasoMaximo, setPasoMaximo] = useState(1);

const [ultimaPantallaPorPaso, setUltimaPantallaPorPaso] = useState({
  1: "simulacion",
  2: "tipoPersona",
  3: "enRevision",
  4: "garantia",
  5: "oferta",
  6: "cuentaBanco",
});

  const [mensajeError, setMensajeError] = useState("");
  const [mensajeInfo, setMensajeInfo] = useState("");

  const [guardando, setGuardando] = useState(false);

  const [archivos, setArchivos] = useState({});

  const [documentosContractuales, setDocumentosContractuales] =
  useState({});

const [creditoActivoInfo, setCreditoActivoInfo] =
  useState({
    credito: null,
    calendario: [],
    pagos: [],
    proximoPago: null,
  });

const [
  creditosContratados,
  setCreditosContratados,
] = useState([]);

const [
  solicitudViva,
  setSolicitudViva,
] = useState(null);

const yaRecuperoRef = useRef(false);
  const creandoDraftRef = useRef(null);

  const colaGuardadoRef = useRef(Promise.resolve());

  const guardandoDraftRef = useRef(false);
  const hidratandoSolicitudRef = useRef(false);

  const [consentimientos, setConsentimientos] = useState({
    privacidad: false,
    buro: false,
    tratamiento: false,
    identidad: false,
  });

  const [datos, setDatos] = useState({
    /* CRÉDITO */
    productoVersionId: "",
    montoSolicitado: "",
    plazoSolicitado: "",
    destino: "",

    /* TIPO PERSONA */
    tipoPersona: "",

    /* CUENTA */
    celular: "",
    correo: "",
    password: "",

    /* PERSONA FÍSICA */
    nombre: "",
    apellidoPaterno: "",
    apellidoMaterno: "",
    curp: "",
    rfc: "",
    nacimiento: "",
    estadoCivil: "",
    regimenMatrimonial: "",
    dependientes: "",

    conyugeNombre: "",
    conyugeCurp: "",
    conyugeRfc: "",

    /* PERSONA MORAL */
    razonSocial: "",
    rfcEmpresa: "",
    fechaConstitucion: "",
    actividadEconomica: "",
    giroMercantil: "",
    nacionalidadEmpresa: "Mexicana",

    representanteLegal: "",
    rfcRepresentante: "",
    curpRepresentante: "",

    propietarioReal: "",
    rfcPropietarioReal: "",

    /* DECLARACIÓN PEP */
    esPep: "",
    tipoPep: "",
    detallePep: "",
    declaracionPepAceptada: false,
    declaracionPepFecha: "",

    /* DOMICILIO */
    calle: "",
    numeroExterior: "",
    colonia: "",
    cp: "",
    municipio: "",
    estado: "",

    /* INGRESOS */
    ocupacion: "",
    empresaActividad: "",
    antiguedad: "",
    ingreso: "",
    ventasMensuales: "",
    frecuenciaPago: "",

    /* GARANTÍA */
    tipoCredito: "",
    tipoGarantia: "",
    descripcionGarantia: "",
    valorGarantia: "",

    garanteNombre: "",
    garanteTelefono: "",
    garanteCorreo: "",
    garanteRfc: "",

/* BANCO */
banco: "",
clabe: "",
fechaPrimerPago: "",

    /* OFERTA DEMO */
    montoAprobado: "10000",
    plazoAprobado: "6",
    tasaAprobada: "55",
    tasaMoratoriaAprobada: "73.5",
    comisionAprobada: "3",
    catAprobado: "",
  });

  const empresa = {
    razonSocial: "FDG5 SERVICIOS, S.A. DE C.V., SOFOM, E.N.R.",
    marca: "TRISAL",

    telefonoComercial: "8441001493",
    correoComercial: "informacion.fdg5@gmail.com",
    sitioWeb: "https://trisalmx.com",

    direccion:
      "Paseo del Valle No. 310, Colonia San Patricio, C.P. 25204, Saltillo, Coahuila de Zaragoza",

    uneTitular: "MAYELA DEL ROSARIO GONZÁLEZ RAMOS",
    uneDireccion:
      "Paseo del Valle No. 310, Colonia San Patricio, C.P. 25204, Saltillo, Coahuila de Zaragoza",
    uneTelefono: "8441001493",
    uneCorreo: "informacion.fdg5@gmail.com",
    uneHorario: "Lunes a viernes de 09:00 a 15:00 horas",
    uneEntidad: "Coahuila",
    uneSucursales: "1",
    uneCanal: "UNE",

    folioMercantil: "N-2024072786",
    escrituraConstitutiva: "187",
    fechaEscrituraConstitutiva: "16/07/2024",
    fechaInscripcionRpc: "14/08/2024",
    representanteLegal: "MAYELA DEL ROSARIO GONZÁLEZ RAMOS",
    reca: "17307-439-043916/01-01273-0626",
    jurisdiccion: "Tribunales locales competentes de Saltillo, Coahuila de Zaragoza",
    ciudadFirma: "Saltillo, Coahuila de Zaragoza",

    condusefTelefono: "55 53 400 999",
    condusefCorreo: "asesoria@condusef.gob.mx",
  };

const producto = {
  nombre: "Crédito Simple TRISAL",

  tipo: "Crédito simple con tasa de interés fija.",

  mercadoObjetivo:
    "Personas físicas con actividad empresarial, profesionistas, comerciantes y personas morales que requieran financiamiento para capital de trabajo, inventario, adquisición de equipo, liquidez u otros destinos autorizados.",

  montoMinimo: 10000,
  montoMaximo: 200000,

  plazoMinimo: 3,
  plazoMaximo: 12,

  tasaTipo: "Fija",

  tasaPromedio: 55,
  tasaMaxima: 80,

  catPromedio: 90.9,
  fechaCalculoCat: "22/09/2026",

  comisionAperturaMinima: 0,
  comisionAperturaMaxima: 5,
  comisionAperturaReferencia: 3,

  metodologiaCat:
    "CAT PROMEDIO 90.9% Sin IVA. Para fines informativos y de comparación. Calculado utilizando condiciones representativas del producto conforme a la metodología aplicable de Banco de México.",
};

  /* =========================================================
     HELPERS NUMÉRICOS
  ========================================================= */

  function numeroONull(valor) {
    if (
      valor === "" ||
      valor === null ||
      valor === undefined
    ) {
      return null;
    }

    const convertido = Number(valor);

    return Number.isFinite(convertido) ? convertido : null;
  }

  function numeroObligatorio(valor) {
    const convertido = numeroONull(valor);

    return convertido ?? 0;
  }

  function esNumeroPositivo(valor) {
    const convertido = numeroONull(valor);

    return convertido !== null && convertido > 0;
  }

  /* =========================================================
     SESIÓN
  ========================================================= */

  useEffect(() => {
    iniciarSesionPersistente();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      async (_event, session) => {

const user = session?.user || null;
if (recuperacionActivaRef.current) {
  return;
}

setUsuario(user);

        if (user) {
          setDatos((prev) => ({
            ...prev,
            correo: user.email || prev.correo || "",
            password: "",
          }));
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

async function iniciarSesionPersistente() {
  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error) {
      throw error;
    }

    // Evitar abrir el portal durante recuperación
    if (recuperacionActivaRef.current) {
      return;
    }

    if (session?.user) {
      setUsuario(session.user);

      setDatos((prev) => ({
        ...prev,
        correo: session.user.email || "",
        password: "",
      }));

      await entrarPortalCliente(session.user.id);

    } else {
      setUsuario(null);

      localStorage.removeItem(
        "trisal_solicitud_borrador"
      );
    }

  } catch (error) {
    console.error(
      "Error recuperando sesión:",
      error
    );
  } finally {
    yaRecuperoRef.current = true;
    setCargandoSesion(false);
  }
}


  /* =========================================================
     NAVEGACIÓN
  ========================================================= */

function ir(nuevaPantalla, opciones = {}) {
  const {
    noGuardarHistorial = false,
    conservarMensajeInfo = false,
  } = opciones;

  setMensajeError("");

  if (!conservarMensajeInfo) {
    setMensajeInfo("");
  }

  setLegalAbierto(false);
  setMenuMovil(false);

  const pasoNuevo =
    PASO_POR_PANTALLA[nuevaPantalla];

  if (pasoNuevo) {
    setPasoMaximo((prev) =>
      Math.max(prev, pasoNuevo)
    );

    if (!noGuardarHistorial) {
      setUltimaPantallaPorPaso(
        (prev) => ({
          ...prev,
          [pasoNuevo]:
            nuevaPantalla,
        })
      );
    }
  }

  setPantalla(nuevaPantalla);

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}

  function navegarPorTracker(numeroPaso) {
    /*
      Solo permite etapas que el usuario ya alcanzó.
      Después de una solicitud enviada, se respetan
      las restricciones del estado.
    */

    if (numeroPaso > pasoMaximo) {
      return;
    }

if (
  ESTADOS_ENVIADOS.includes(
    estadoSolicitud
  ) &&
  numeroPaso < 3
) {
  return;
}

    const destino =
      ultimaPantallaPorPaso[numeroPaso] ||
      PASOS.find((p) => p.numero === numeroPaso)?.pantallaBase;

    if (!destino) {
      return;
    }

    if (
  !puedeAbrirPantallaProtegida(
    destino
  )
) {
  return;
}

    ir(destino, {
      noGuardarHistorial: true,
    });
  }

async function regresarA(pantallaAnterior) {
  setMensajeError("");
  setMensajeInfo("");

  // Navegamos inmediatamente para que el usuario
  // no tenga que esperar a Supabase.
  ir(pantallaAnterior, {
    noGuardarHistorial: true,
  });

  // Si existe una sesión y seguimos en DRAFT,
  // dejamos persistida explícitamente la pantalla
  // a la que regresó el usuario.
  if (
    usuario?.id &&
    estadoSolicitud === "DRAFT"
  ) {
    try {
      await guardarBorradorSupabase(
        pantallaAnterior
      );
    } catch (error) {
      console.error(
        "Error guardando navegación hacia atrás:",
        error
      );
    }
  }
}

function puedeAbrirPantallaProtegida(
  pantallaDestino
) {
  if (pantallaDestino === "oferta") {
    return [
      "APPROVED",
      "CONTRACTING",
      "READY_TO_DISBURSE",
      "SIGNED",
      "DISBURSED",
    ].includes(estadoSolicitud);
  }

  if (pantallaDestino === "cuentaBanco") {
    return [
      "APPROVED",
      "CONTRACTING",
      "READY_TO_DISBURSE",
      "SIGNED",
      "DISBURSED",
    ].includes(estadoSolicitud);
  }

  if (
    [
      "contratos",
      "firma",
      "tesoreriaCliente",
      "creditoActivo",
    ].includes(pantallaDestino)
  ) {
    return [
      "CONTRACTING",
      "READY_TO_DISBURSE",
      "SIGNED",
      "DISBURSED",
    ].includes(estadoSolicitud);
  }

  return true;
}

    /* =========================================================
     para consultar cada 1o seg si se aprobo o no
  ========================================================= */

useEffect(() => {
  /*
    Actualización automática de pantallas
    cuyo estado depende de acciones realizadas
    desde Backoffice.

    - enRevision:
        espera decisión del analista.

    - firma:
        espera confirmación de firma.

    - tesoreriaCliente:
        espera confirmación de dispersión.
  */

  const pantallasConActualizacionAutomatica = [
    "enRevision",
    "firma",
    "tesoreriaCliente",
  ];

  if (
    !usuario ||
    !pantallasConActualizacionAutomatica.includes(
      pantalla
    )
  ) {
    return;
  }

  const intervalo = setInterval(
    async () => {
      try {
        await recuperarSolicitud(usuario.id);
      } catch (error) {
        console.error(
          "Error actualizando estado de la solicitud:",
          error
        );
      }
    },
    10000
  );

  return () => {
    clearInterval(intervalo);
  };
}, [usuario, pantalla]);

  /* =========================================================
     AUTO-GUARDADO SUPABASE
  ========================================================= */

  useEffect(() => {   
if (recuperacionActivaRef.current) {
  return;
}
    if (
      !usuario ||
      cargandoSesion ||
      !yaRecuperoRef.current
    ) {
      return;
    }

    if (PANTALLAS_PUBLICAS.includes(pantalla)) {
      return;
    }

    // No crear aplicaciones sin identidad del solicitante.
    if (hidratandoSolicitudRef.current || guardandoDraftRef.current) return;
    if (!solicitudId && !identidadMinimaCompleta(datos)) {
      return;
    }

if (ESTADOS_ENVIADOS.includes(estadoSolicitud)) {
  return;
}

/*
  Consultar un crédito contratado nunca
  debe modificar una solicitud DRAFT.
*/
if (
  pantalla === "creditoActivo" ||
  pantalla === "misCreditos"
) {
  return;
}

const timer = setTimeout(() => {
  if (
    recuperacionActivaRef.current ||
    !usuario?.id ||
    estadoSolicitud !== "DRAFT"
  ) {
    return;
  }

  guardarBorradorSupabase().catch(
    (error) => {
      console.error(
        "Error en autoguardado:",
        error
      );
    }
  );
}, 1400);

    return () => clearTimeout(timer);
  }, [
    datos,
    pantalla,
    consentimientos,
    usuario,
    cargandoSesion,
    pasoMaximo,
    ultimaPantallaPorPaso,
    estadoSolicitud,
    recuperacionActiva,
    solicitudId,
  ]);


useEffect(() => {  
if (recuperacionActivaRef.current) {
  return;
}
  if (!usuario?.id) {
    setCreditosContratados([]);
    setSolicitudViva(null);
    setPerfilUsuario(null);
    return;
  }

  cargarCreditosContratados(
    usuario.id
  );

  cargarSolicitudViva(
    usuario.id
  );

  cargarPerfilUsuario(
    usuario.id
  );
}, [
  usuario?.id,
  estadoSolicitud,
  recuperacionActiva,
]);

async function obtenerOCrearDraft(userId) {
  if (creandoDraftRef.current) return creandoDraftRef.current;
  const tarea = obtenerOCrearDraftInterno(userId);
  creandoDraftRef.current = tarea;
  try { return await tarea; } finally { creandoDraftRef.current = null; }
}

async function obtenerOCrearDraftInterno(userId) {
  if (!userId) {
    throw new Error(
      "No hay un usuario autenticado."
    );
  }

  /*
    1. Si React ya conoce una solicitud,
    comprobamos que siga perteneciendo
    al usuario.

    Ya NO exigimos que sea DRAFT.
  */
  if (solicitudId) {
    const {
      data: solicitudActual,
      error: solicitudActualError,
    } = await supabase
      .from("Aplicaciones")
      .select(`
        id,
        folio,
        estado,
        pantalla_actual
      `)
      .eq("id", solicitudId)
      .eq("user_id", userId)
      .maybeSingle();

    if (solicitudActualError) {
      throw solicitudActualError;
    }

    if (
      solicitudActual?.id &&
      ESTADOS_SOLICITUD_VIVA.includes(
        solicitudActual.estado
      )
    ) {
      setSolicitudId(
        solicitudActual.id
      );

      if (solicitudActual.folio) {
        setFolio(
          solicitudActual.folio
        );
      }

      setEstadoSolicitud(
        solicitudActual.estado
      );

      return solicitudActual.id;
    }
  }

  /*
    2. Antes de crear absolutamente nada,
    buscamos cualquier solicitud VIVA
    del usuario.

    Esto incluye SUBMITTED,
    INFORMATION_REQUESTED, APPROVED, etc.
  */
  const {
    data: solicitudViva,
    error: buscarError,
  } = await supabase
    .from("Aplicaciones")
    .select(`
      id,
      folio,
      estado,
      pantalla_actual,
      datos_borrador,
      actualizado_en
    `)
    .eq("user_id", userId)
    .in(
      "estado",
      ESTADOS_SOLICITUD_VIVA
    )
    .order("actualizado_en", {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  if (buscarError) {
    throw buscarError;
  }

  /*
    3. Si existe una solicitud viva,
    reutilizamos ESA.

    No importa si es DRAFT,
    SUBMITTED o INFORMATION_REQUESTED.
  */
if (solicitudViva?.id) {
  setSolicitudId(
    solicitudViva.id
  );

  setFolio(
    solicitudViva.folio || ""
  );

  setEstadoSolicitud(
    solicitudViva.estado
  );

  /*
    IMPORTANTE:
    Si la solicitud ya fue enviada,
    simplemente devolvemos su ID.

    Nunca intentamos crear un DRAFT.
  */
  return solicitudViva.id;
}

  /*
    4. Sólo llegamos aquí cuando realmente
    NO existe ninguna solicitud viva.

    Entonces sí podemos crear una nueva.
  */
  if (!identidadMinimaCompleta(datos)) {
    return null;
  }

  const ahora =
    new Date().toISOString();

  const datosSeguros = {
    ...datos,
    password: "",
  };

const payload = {
  sofom_id: "22cb6baf-0292-4ee3-80cd-3dc8f1fdfe37",
  user_id: userId,
  tipo_persona: datos.tipoPersona,
    nombre: obtenerNombreSolicitud() || null,
    correo: datos.correo || usuario?.email || null,
    celular: datos.celular || null,
    monto: numeroONull(datos.montoSolicitado),
    plazo: numeroONull(datos.plazoSolicitado),
    destino: datos.destino || null,

    estado: "DRAFT",

    pantalla_actual:
      pantalla || "simulacion",

    datos_borrador: {
      datos:
        datosSeguros,

      consentimientos,

      pasoMaximo,

      ultimaPantallaPorPaso,
    },

    actualizado_en: ahora,
  };

  const {
    data: creada,
    error: crearError,
  } = await supabase
    .from("Aplicaciones")
    .insert(payload)
    .select(`
      id,
      folio,
      estado,
      pantalla_actual
    `)
    .single();

  /*
    Protección adicional ante dos llamadas
    simultáneas.
  */
if (
  crearError?.code === "23505"
) {
  const {
    data: existente,
    error: recuperarError,
  } = await supabase
    .from("Aplicaciones")
    .select(`
      id,
      folio,
      estado,
      pantalla_actual
    `)
    .eq("user_id", userId)
    .in(
      "estado",
      ESTADOS_SOLICITUD_VIVA
    )
    .order("actualizado_en", {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  if (recuperarError) {
    throw recuperarError;
  }

  if (!existente?.id) {
    throw new Error(
      "Existe una solicitud activa, pero no pudimos recuperarla."
    );
  }

  setSolicitudId(existente.id);
  setFolio(existente.folio || "");
  setEstadoSolicitud(existente.estado);

  return existente.id;
}

/*
  Si hubo otro error distinto a 23505,
  sí lo lanzamos.
*/
if (crearError) {
  throw crearError;
}

if (!creada?.id) {
  throw new Error(
    "La solicitud fue creada, pero no pudimos recuperarla."
  );
}

setSolicitudId(creada.id);
setFolio(creada.folio || "");
setEstadoSolicitud(creada.estado);

return creada.id;
} // ← ESTE CIERRA obtenerOCrearDraft()


async function ejecutarGuardadoBorrador(
  pantallaDestino = pantalla
) {
  if (!usuario?.id) {
    return null;
  }

  try {
    /*
      obtenerOCrearDraft() es ahora el ÚNICO
      encargado de buscar o crear el DRAFT.

      Esta función solamente guarda cambios.
    */
    const id = await obtenerOCrearDraft( usuario.id );

    const { data: solicitudEstado, error: estadoError } =
  await supabase
    .from("Aplicaciones")
    .select("estado")
    .eq("id", id)
    .eq("user_id", usuario.id)
    .single();

if (estadoError) {
  throw estadoError;
}

if (solicitudEstado.estado !== "DRAFT") {
  // La solicitud ya avanzó.
  // No sobrescribimos sus datos.
  return id;
}
    if (!id) {
      throw new Error(
        "No se pudo obtener la solicitud."
      );
    }

    const datosSeguros = {
      ...datos,
      password: "",
    };

    const ahora =
      new Date().toISOString();

    const payload = {
      tipo_persona:
        datos.tipoPersona || null,

      nombre:
        obtenerNombreSolicitud() ||
        null,

      correo:
        datos.correo ||
        usuario.email ||
        null,

      celular:
        datos.celular || null,

      monto:
        numeroONull(
          datos.montoSolicitado
        ),

      plazo:
        numeroONull(
          datos.plazoSolicitado
        ),

      destino:
        datos.destino || null,

      ingreso:
        datos.tipoPersona ===
        "fisica"
          ? numeroONull(
              datos.ingreso
            )
          : numeroONull(
              datos.ventasMensuales
            ),

      /*
        Ya NO dejamos que el cliente
        determine con/sin garantía.

        Estos campos se definirán
        posteriormente en análisis.
      */
      tipo_credito:
        null,

      es_pep:
        datos.esPep === "si"
          ? true
          : datos.esPep === "no"
          ? false
          : null,

      tipo_pep:
        datos.esPep === "no"
          ? "NO_PEP"
          : datos.tipoPep || null,

      detalle_pep:
        datos.esPep === "si"
          ? datos.detallePep || null
          : null,

      declaracion_pep_aceptada:
        Boolean(
          datos.declaracionPepAceptada
        ),

      declaracion_pep_fecha:
        datos.declaracionPepFecha ||
        null,

      pantalla_actual:
        pantallaDestino,

      datos_borrador: {
        datos:
          datosSeguros,

        consentimientos,

        pasoMaximo,

        ultimaPantallaPorPaso,
      },

      actualizado_en:
        ahora,
    };

    const { data: confirmado, error } = await supabase
      .from("Aplicaciones")
      .update(payload)
      .eq("id", id)
      .eq("user_id", usuario.id)
      .eq("estado", "DRAFT")
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!confirmado?.id) throw new Error("No se confirmó el guardado del borrador DRAFT.");
    return id;
  } catch (error) {
    console.error(
      "Error guardando borrador:",
      error
    );

    setMensajeError("No se guardaron los últimos cambios. Revisa tu conexión e inténtalo nuevamente.");
    return null;
  }
}

function guardarBorradorSupabase(
  pantallaDestino = pantalla
) {
  const ejecutar = () =>
    ejecutarGuardadoBorrador(pantallaDestino);

  const tarea = colaGuardadoRef.current.then(
    ejecutar,
    ejecutar
  );

  colaGuardadoRef.current = tarea.catch(
    (error) => {
      console.error(
        "Error en cola de guardado:",
        error
      );
    }
  );

  return tarea;
}

  async function cargarDocumentos(aplicacionId) {
    if (!aplicacionId) return;

    const { data, error } = await supabase
      .from("DocumentosSolicitud")
      .select(
        "id, tipo_documento, nombre_archivo, storage_path, estado, observaciones, version, es_actual, subido_en, updated_at"
      )
      .eq("aplicacion_id", aplicacionId)
      .eq("es_actual", true);

    if (error) {
      console.error("No se pudieron recuperar los documentos:", error);
      return;
    }

    const documentosRecuperados = {};

    (data || []).forEach((documento) => {
      documentosRecuperados[documento.tipo_documento] = {
        id: documento.id,
        name: documento.nombre_archivo || documento.tipo_documento,
        storagePath: documento.storage_path,
        estado: documento.estado || "PENDING",
        observaciones: documento.observaciones || "",
        version: documento.version || 1,
        subidoEn: documento.subido_en || documento.updated_at || null,
        remoto: true,
      };
    });

   setArchivos(documentosRecuperados);

return documentosRecuperados;
}

  async function cargarDecisionCredito(aplicacionId) {
    if (!aplicacionId) return null;

    const { data, error } = await supabase
      .from("DecisionesCredito")
      .select(
        "decision, monto_aprobado, plazo_aprobado, tasa_anual, tasa_moratoria, comision_apertura, cat, condiciones"
      )
      .eq("aplicacion_id", aplicacionId)
      .maybeSingle();

    if (error) {
      console.error("No se pudo recuperar la decisión:", error);
      return null;
    }

    if (!data) return null;

    setDatos((prev) => ({
      ...prev,
      montoAprobado:
        data.monto_aprobado === null || data.monto_aprobado === undefined
          ? prev.montoAprobado
          : String(data.monto_aprobado),
      plazoAprobado:
        data.plazo_aprobado === null || data.plazo_aprobado === undefined
          ? prev.plazoAprobado
          : String(data.plazo_aprobado),
      tasaAprobada:
        data.tasa_anual === null || data.tasa_anual === undefined
          ? prev.tasaAprobada
          : String(data.tasa_anual),
      tasaMoratoriaAprobada:
        data.tasa_moratoria === null || data.tasa_moratoria === undefined
          ? String(
              Number(
                (Number(data.tasa_anual ?? prev.tasaAprobada ?? 0) * 1.5).toFixed(2)
              )
            )
          : String(data.tasa_moratoria),
      comisionAprobada:
        data.comision_apertura === null || data.comision_apertura === undefined
          ? prev.comisionAprobada
          : String(data.comision_apertura),
      catAprobado:
        data.cat === null || data.cat === undefined
          ? prev.catAprobado
          : String(data.cat),
    }));

    return data;
  }

async function cargarDocumentosContractuales(
  aplicacionId
) {
  if (!aplicacionId) {
    setDocumentosContractuales({});
    return {};
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setDocumentosContractuales({});
      return {};
    }

    const response =
      await fetch(
        `/api/generar-documentos-contractuales?aplicacion_id=${encodeURIComponent(
          aplicacionId
        )}`,
        {
          method: "GET",

          headers: {
            Authorization:
              `Bearer ${session.access_token}`,
          },
        }
      );

    const resultado =
      await response.json();

    if (
      !response.ok ||
      !resultado?.ok
    ) {
      throw new Error(
        resultado?.error ||
        "No pudimos recuperar los documentos contractuales."
      );
    }

    const recuperados =
      resultado.documents_by_type ||
      {};

    console.log(
      "DOCUMENTOS CONTRACTUALES RECUPERADOS:",
      recuperados
    );

    setDocumentosContractuales(
      recuperados
    );

    return recuperados;
  } catch (error) {
    console.error(
      "Error recuperando documentos contractuales:",
      error
    );

    setDocumentosContractuales({});

    return {};
  }
}

async function guardarPerfilUsuario({
  nombre,
  apellidoPaterno,
  apellidoMaterno,
}) {
  if (!usuario?.id) {
    return null;
  }

  const nombreLimpio =
    String(nombre || "").trim();

  if (!nombreLimpio) {
    return null;
  }

  try {
    const {
      data,
      error,
    } = await supabase
      .from("PerfilesUsuarios")
      .upsert(
        {
          user_id: usuario.id,

          nombre:
            nombreLimpio,

          apellido_paterno:
            String(
              apellidoPaterno || ""
            ).trim() || null,

          apellido_materno:
            String(
              apellidoMaterno || ""
            ).trim() || null,

          updated_at:
            new Date().toISOString(),
        },
        {
          onConflict: "user_id",
        }
      )
      .select(`
        user_id,
        nombre,
        apellido_paterno,
        apellido_materno
      `)
      .single();

    if (error) {
      throw error;
    }

    setPerfilUsuario(data);

    return data;
  } catch (error) {
    console.error(
      "Error guardando perfil del usuario:",
      error
    );

    return null;
  }
}

async function cargarPerfilUsuario(
  userId = usuario?.id
) {
  if (!userId) {
    setPerfilUsuario(null);
    return null;
  }

  try {
    const {
      data,
      error,
    } = await supabase
      .from("PerfilesUsuarios")
      .select(`
        user_id,
        nombre,
        apellido_paterno,
        apellido_materno
      `)
      .eq(
        "user_id",
        userId
      )
      .maybeSingle();

    if (error) {
      throw error;
    }

    setPerfilUsuario(
      data || null
    );

    return data || null;
  } catch (error) {
    console.error(
      "Error cargando perfil:",
      error
    );

    setPerfilUsuario(null);

    return null;
  }
}

async function cargarSolicitudViva(
  userId = usuario?.id
) {
  if (!userId) {
    setSolicitudViva(null);
    return null;
  }

  try {
    const {
      data,
      error,
    } = await supabase
      .from("Aplicaciones")
      .select(`
        id,
        folio,
        estado,
        pantalla_actual,
        actualizado_en
      `)
      .eq(
        "user_id",
        userId
      )
      .in(
        "estado",
        ESTADOS_SOLICITUD_VIVA
      )
      .order(
        "actualizado_en",
        {
          ascending: false,
        }
      )
      .limit(1)
      .maybeSingle();

    if (error) {
      throw error;
    }

    setSolicitudViva(
      data || null
    );

    return data || null;
  } catch (error) {
    console.error(
      "Error cargando solicitud viva:",
      error
    );

    setSolicitudViva(null);

    return null;
  }
}

async function cargarCreditosContratados(
  userId = usuario?.id
) {
  if (!userId) {
    setCreditosContratados([]);
    return [];
  }

  try {
    /* =========================================
       1. APLICACIONES DEL USUARIO
    ========================================= */

    const {
      data: aplicaciones,
      error: errorAplicaciones,
    } = await supabase
      .from("Aplicaciones")
      .select(`
        id,
        estado
      `)
      .eq(
        "user_id",
        userId
      );

    if (errorAplicaciones) {
      throw errorAplicaciones;
    }

    const idsAplicaciones =
      (aplicaciones || [])
        .map((item) => item.id)
        .filter(Boolean);

    if (
      idsAplicaciones.length === 0
    ) {
      setCreditosContratados([]);
      return [];
    }

    /* =========================================
       2. CRÉDITOS DEL USUARIO
    ========================================= */

    const {
      data: creditos,
      error: errorCreditos,
    } = await supabase
      .from("Creditos")
      .select(`
        id,
        aplicacion_id,
        folio_credito,
        monto_original,
        saldo_capital,
        plazo_meses,
        estado,
        fecha_dispersion,
        fecha_vencimiento,
        created_at
      `)
      .in(
        "aplicacion_id",
        idsAplicaciones
      )
      .order(
        "created_at",
        {
          ascending: false,
        }
      );

    if (errorCreditos) {
      throw errorCreditos;
    }

    /* =========================================
       3. IDENTIFICAR CRÉDITOS CONTRATADOS
    ========================================= */

    const contratados =
      (creditos || []).filter(
        (credito) => {
          const aplicacion =
            (aplicaciones || [])
              .find(
                (item) =>
                  item.id ===
                  credito.aplicacion_id
              );

          const estadoAplicacion =
            String(
              aplicacion?.estado || ""
            ).toUpperCase();

          const estadoCredito =
            String(
              credito.estado || ""
            ).toUpperCase();

          return (
            estadoAplicacion ===
              "DISBURSED" ||

            Boolean(
              credito.fecha_dispersion
            ) ||

            [
              "ACTIVE",
              "DISBURSED",
              "PAST_DUE",
              "PAID",
              "CLOSED",
            ].includes(
              estadoCredito
            )
          );
        }
      );

    if (
      contratados.length === 0
    ) {
      setCreditosContratados([]);
      return [];
    }

    /* =========================================
       4. CALENDARIO DE TODOS LOS CRÉDITOS
    ========================================= */

    const idsCreditos =
      contratados.map(
        (credito) => credito.id
      );

    const {
      data: calendario,
      error: errorCalendario,
    } = await supabase
      .from("CalendarioPagos")
      .select(`
        id,
        credito_id,
        numero_pago,
        fecha_vencimiento,
        pago_total,
        monto_pagado,
        estado
      `)
      .in(
        "credito_id",
        idsCreditos
      )
      .order(
        "numero_pago",
        {
          ascending: true,
        }
      );

    if (errorCalendario) {
      throw errorCalendario;
    }

    /* =========================================
       5. PRÓXIMO PAGO DE CADA CRÉDITO
    ========================================= */

    const creditosConPago =
      contratados.map(
        (credito) => {
          const cuotasCredito =
            (calendario || [])
              .filter(
                (cuota) =>
                  cuota.credito_id ===
                  credito.id
              );

          /*
            Primer pago que todavía tenga
            dinero pendiente.
          */
          const proximoPago =
            cuotasCredito.find(
              (cuota) => {
                const total =
                  Number(
                    cuota.pago_total || 0
                  );

                const pagado =
                  Number(
                    cuota.monto_pagado || 0
                  );

                return pagado < total;
              }
            ) || null;

          const montoProximoPago =
            proximoPago
              ? Math.max(
                  Number(
                    proximoPago
                      .pago_total || 0
                  ) -
                    Number(
                      proximoPago
                        .monto_pagado || 0
                    ),
                  0
                )
              : 0;

          return {
            ...credito,

            proximoPago,

            montoProximoPago,
          };
        }
      );

    setCreditosContratados(
      creditosConPago
    );

    return creditosConPago;

  } catch (error) {
    console.error(
      "Error cargando créditos contratados:",
      error
    );

    setCreditosContratados([]);

    return [];
  }
}

async function cargarCreditoActivo(
  aplicacionId
) {
  if (!aplicacionId) {
    setCreditoActivoInfo({
      credito: null,
      calendario: [],
      pagos: [],
      proximoPago: null,
    });

    return null;
  }

  try {
    /* =========================================
       1. OBTENER CRÉDITO
    ========================================= */

    const {
      data: credito,
      error: errorCredito,
    } = await supabase
      .from("Creditos")
      .select(`
        id,
        aplicacion_id,
        folio_credito,
        monto_original,
        saldo_capital,
        plazo_meses,
        tasa_anual,
        cat,
        comision_apertura,
        fecha_contrato,
        fecha_dispersion,
        fecha_vencimiento,
        estado
      `)
      .eq(
        "aplicacion_id",
        aplicacionId
      )
      .maybeSingle();

    if (errorCredito) {
      throw errorCredito;
    }

    if (!credito?.id) {
      console.warn(
        "No encontramos crédito para la aplicación:",
        aplicacionId
      );

      setCreditoActivoInfo({
        credito: null,
        calendario: [],
        pagos: [],
        proximoPago: null,
      });

      return null;
    }

    /* =========================================
       2. CARGAR CALENDARIO
    ========================================= */

    const {
      data: calendario,
      error: errorCalendario,
    } = await supabase
      .from("CalendarioPagos")
      .select(`
        id,
        credito_id,
        numero_pago,
        fecha_vencimiento,
        saldo_inicial,
        capital,
        interes,
        iva_interes,
        comisiones,
        iva_comision,
        pago_total,
        monto_pagado,
        fecha_ultimo_pago,
        estado,
        interes_moratorio,
        capital_vencido,
        saldo_exigible,
        dias_mora
      `)
      .eq(
        "credito_id",
        credito.id
      )
      .order(
        "numero_pago",
        {
          ascending: true,
        }
      );

    if (errorCalendario) {
      throw errorCalendario;
    }

    /* =========================================
       3. CARGAR PAGOS REALIZADOS
    ========================================= */

    const {
      data: pagos,
      error: errorPagos,
    } = await supabase
      .from("Pagos")
      .select(`
        id,
        credito_id,
        calendario_pago_id,
        monto,
        fecha_pago,
        referencia,
        metodo,
        origen,
        conciliado
      `)
      .eq(
        "credito_id",
        credito.id
      )
      .order(
        "fecha_pago",
        {
          ascending: false,
        }
      );

    if (errorPagos) {
      throw errorPagos;
    }

    /* =========================================
       4. DETERMINAR PRÓXIMO PAGO
    ========================================= */

    const proximoPago =
      (calendario || []).find(
        (cuota) => {
          const total =
            Number(
              cuota.pago_total || 0
            );

          const pagado =
            Number(
              cuota.monto_pagado || 0
            );

          return pagado < total;
        }
      ) || null;

    const informacion = {
      credito,
      calendario:
        calendario || [],
      pagos:
        pagos || [],
      proximoPago,
    };

    console.log(
      "CRÉDITO ACTIVO RECUPERADO:",
      informacion
    );

    setCreditoActivoInfo(
      informacion
    );

    return informacion;
  } catch (error) {
    console.error(
      "Error recuperando crédito activo:",
      error
    );

    setCreditoActivoInfo({
      credito: null,
      calendario: [],
      pagos: [],
      proximoPago: null,
    });

    return null;
  }
}

async function abrirCredito(credito) {
  if (!credito?.aplicacion_id) {
    mostrarError(
      "No encontramos la solicitud asociada al crédito."
    );
    return;
  }

  try {
    setMensajeError("");
    setMensajeInfo("");

    setSolicitudId(
      credito.aplicacion_id
    );

    const [
      informacionCredito,
      documentos,
    ] = await Promise.all([
      cargarCreditoActivo(
        credito.aplicacion_id
      ),

      cargarDocumentosContractuales(
        credito.aplicacion_id
      ),
    ]);

    if (!informacionCredito?.credito) {
      mostrarError(
        "No pudimos recuperar la información del crédito."
      );
      return;
    }

    setDocumentosContractuales(
      documentos || {}
    );

    ir("creditoActivo");
  } catch (error) {
    console.error(
      "Error abriendo crédito:",
      error
    );

    mostrarError(
      "No pudimos abrir el crédito."
    );
  }
}

  /* =========================================================
     RECUPERAR SOLICITUD
  ========================================================= */

  async function recuperarSolicitud(userId) {
    hidratandoSolicitudRef.current = true;
    try {
      const { data, error } = await supabase
        .from("Aplicaciones")
.select(
  `
  id,
  folio,
  estado,
  pantalla_actual,
  datos_borrador,
  tipo_credito,
  tipo_garantia,
  requiere_garantia,
  garantia_solicitada_en,
  es_pep,
  tipo_pep,
  detalle_pep,
  declaracion_pep_aceptada,
  declaracion_pep_fecha,
  actualizado_en
  `
)
        .eq("user_id", userId)
.in("estado", [
  "DRAFT",
  "SUBMITTED",
  "DOCUMENT_REVIEW",
  "IN_ANALYSIS",
  "INFORMATION_REQUESTED",
  "CREDIT_COMMITTEE",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "CONTRACTING",
  "READY_TO_DISBURSE",
  "DISBURSED",
  "SIGNED",
])
        .order("actualizado_en", {
          ascending: false,
        })
        .limit(1)
        .maybeSingle();

if (error) {
  console.error(
    "Error recuperando solicitud:",
    error
  );
  return false;
}

if (!data) {
  return false;
}

      setSolicitudId(data.id);
      setEstadoSolicitud(data.estado || "DRAFT");

      setRequiereGarantia(
  data.requiere_garantia === true
    ? true
    : data.requiere_garantia === false
      ? false
      : null
);

setTipoGarantiaSolicitada(
  data.tipo_garantia || ""
);

setGarantiaSolicitadaEn(
  data.garantia_solicitada_en || null
);

      const documentosRecuperados =
  await cargarDocumentos(data.id);

const documentosRechazados =
  Object.entries(documentosRecuperados || {})
    .filter(
      ([, documento]) =>
        documento?.estado === "REJECTED"
    )
    .map(([tipo]) => tipo);

      if (data.folio) {
        setFolio(data.folio);
      }

      const borrador = data.datos_borrador;

      if (borrador?.datos) {
        setDatos((prev) => ({
          ...prev,
          ...borrador.datos,
          password: "",
        }));
      }

      setDatos((prev) => ({
        ...prev,
        esPep:
          data.es_pep === true
            ? "si"
            : data.es_pep === false
            ? "no"
            : prev.esPep,
        tipoPep: data.tipo_pep || prev.tipoPep,
        detallePep: data.detalle_pep || prev.detallePep,
        declaracionPepAceptada:
          data.declaracion_pep_aceptada ?? prev.declaracionPepAceptada,
        declaracionPepFecha:
          data.declaracion_pep_fecha || prev.declaracionPepFecha,
      }));

      if (borrador?.consentimientos) {
        setConsentimientos(borrador.consentimientos);
      }

      if (borrador?.pasoMaximo) {
        setPasoMaximo(borrador.pasoMaximo);
      }

      if (borrador?.ultimaPantallaPorPaso) {
        setUltimaPantallaPorPaso((prev) => ({
          ...prev,
          ...borrador.ultimaPantallaPorPaso,
        }));
      }

      if (data.estado === "DRAFT") {
        const pantallaRecuperada =
          data.pantalla_actual || "simulacion";

        const paso =
          PASO_POR_PANTALLA[pantallaRecuperada] || 1;

        setPasoMaximo((prev) => Math.max(prev, paso));

        setPantalla(pantallaRecuperada);

        return true;
      }

      if (documentosRechazados.length > 0) {
  const documentosFinancieros = [
    "estadosCuenta",
    "comprobanteIngresos",
    "declaraciones",
    "estadosFinancieros",
  ];

  const tieneRechazoIdentidad =
    documentosRechazados.some(
      (tipo) =>
        !documentosFinancieros.includes(tipo)
    );

  const tieneRechazoFinanciero =
    documentosRechazados.some(
      (tipo) =>
        documentosFinancieros.includes(tipo)
    );

  setPasoMaximo((prev) =>
    Math.max(prev, 2)
  );

  if (tieneRechazoIdentidad) {
    setPantalla("documentosIdentidad");
    return true;
  }

  if (tieneRechazoFinanciero) {
    setPantalla("documentosFinancieros");
    return true;
  }
}

if (
  [
    "SUBMITTED",
    "DOCUMENT_REVIEW",
    "IN_ANALYSIS",
    "INFORMATION_REQUESTED",
    "CREDIT_COMMITTEE",
    "IN_REVIEW",
  ].includes(data.estado)
) {
  /*
    El analista todavía no ha solicitado garantía.
    El cliente permanece esperando en Revisión.
  */
  if (data.requiere_garantia !== true) {
    setPasoMaximo((prev) =>
      Math.max(prev, 3)
    );

    setUltimaPantallaPorPaso((prev) => ({
      ...prev,
      3: "enRevision",
    }));

    setPantalla("enRevision");

    return true;
  }

  /*
    El analista determinó que sí requiere garantía.
  */
  setPasoMaximo((prev) =>
    Math.max(prev, 4)
  );

  setUltimaPantallaPorPaso((prev) => ({
    ...prev,
    3: "enRevision",
    4:
      data.tipo_garantia === "Obligado solidario"
        ? "obligado"
        : "garantia",
  }));

  /*
    Guardamos también el tipo solicitado
    dentro de datos para que la pantalla
    pueda utilizarlo.
  */
  setDatos((prev) => ({
    ...prev,

    tipoCredito: "con",

    tipoGarantia:
      data.tipo_garantia ||
      prev.tipoGarantia,
  }));

  setPantalla(
    data.tipo_garantia === "Obligado solidario"
      ? "obligado"
      : "garantia"
  );

  return true;
}

if (data.estado === "APPROVED") {
  await cargarDecisionCredito(
    data.id
  );

  /*
    Internamente Oferta continúa siendo
    paso 5.

    Si no hubo garantía, Tracker la
    mostrará visualmente como paso 4.
  */

  setPasoMaximo((prev) =>
    Math.max(prev, 5)
  );

  setUltimaPantallaPorPaso(
    (prev) => ({
      ...prev,

      3: "enRevision",

      ...(data.requiere_garantia ===
      true
        ? {
            4:
              data.tipo_garantia ===
              "Obligado solidario"
                ? "obligado"
                : "garantia",
          }
        : {}),

      5: "oferta",
    })
  );

  setDatos((prev) => ({
    ...prev,

    tipoCredito:
      data.requiere_garantia === true
        ? "con"
        : "sin",

    tipoGarantia:
      data.requiere_garantia === true
        ? data.tipo_garantia ||
          prev.tipoGarantia
        : "",
  }));

  setPantalla("oferta");

  return true;
}


/* =========================================
   CONTRATACIÓN
========================================= */

if (data.estado === "CONTRACTING") {
  /*
    Recuperamos los documentos ya existentes.

    IMPORTANTE:
    aquí NO generamos documentos nuevos.
    Sólo recuperamos los que ya existen en BD.
  */
  await cargarDocumentosContractuales(
    data.id
  );

  setPasoMaximo(6);

  setPantalla(
    data.pantalla_actual || "contratos"
  );

  return true;
}


if (data.estado === "READY_TO_DISBURSE") {
  setPasoMaximo(6);
  setPantalla("tesoreriaCliente");

  return true;
}


if (data.estado === "SIGNED") {
  setPasoMaximo(6);
  setPantalla("tesoreriaCliente");
  return true;
}


if (data.estado === "DISBURSED") {
  await Promise.all([
    cargarDocumentosContractuales(
      data.id
    ),

    cargarCreditoActivo(
      data.id
    ),
  ]);

  setPasoMaximo(6);

  setPantalla(
    "creditoActivo"
  );

  return true;
}
      return true;
} catch (error) {
  console.error(
    "Error recuperando solicitud:",
    error
  );

  return false;
}
  }

async function iniciarNuevaSolicitud() {
  setMensajeError("");
  setMensajeInfo("");

  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error) {
      throw error;
    }

    if (!session?.user?.id) {
      limpiarSolicitudEnMemoria();
      ir("registro");
      return;
    }

    /*
      PRIMERO buscamos si ya existe un DRAFT.

      Si existe, NO lo reiniciamos.
      Recuperamos exactamente donde se quedó.
    */
    const {
      data: draftExistente,
      error: errorDraft,
    } = await supabase
      .from("Aplicaciones")
      .select(`
        id,
        folio,
        estado,
        pantalla_actual
      `)
      .eq(
        "user_id",
        session.user.id
      )
      .eq(
        "estado",
        "DRAFT"
      )
      .order(
        "actualizado_en",
        {
          ascending: false,
        }
      )
      .limit(1)
      .maybeSingle();

    if (errorDraft) {
      throw errorDraft;
    }

    /*
      YA EXISTE UNA SOLICITUD NUEVA EN PROCESO.

      Ejemplo: TRI-000002.

      La recuperamos en lugar de crear otra
      o mandarla otra vez a simulación.
    */
    if (draftExistente?.id) {
      await recuperarSolicitud(
        session.user.id
      );

      return;
    }

    // No crear una solicitud hasta que se capturen datos personales.
    // Evitamos usar el estado anterior de React inmediatamente después de limpiarlo.
    limpiarSolicitudEnMemoria();
    ir("simulacion");
  } catch (error) {
    console.error(
      "Error iniciando nueva solicitud:",
      error
    );

    mostrarError(
      "No pudimos iniciar o recuperar tu nueva solicitud."
    );
  }
}

async function entrarPortalCliente(userId) {
  if (!userId) {
    ir("loginCliente");
    return;
  }

  try {
    setMensajeError("");
    setMensajeInfo("");

    // 1. La prioridad después del login son los créditos contratados.
    const creditos =
      await cargarCreditosContratados(userId);

    // Tiene 2 o más créditos → Mis créditos
    if (creditos.length >= 2) {
      ir("misCreditos");
      return;
    }

    // Tiene exactamente 1 → abrir directamente Mi crédito
    if (creditos.length === 1) {
      await abrirCredito(creditos[0]);
      return;
    }

    // 2. Si no tiene créditos, buscamos una solicitud en proceso.
    const viva =
      await cargarSolicitudViva(userId);

    if (viva?.id) {
      await recuperarSolicitud(userId);
      return;
    }

    // 3. No tiene crédito ni solicitud.
    limpiarSolicitudEnMemoria();
    ir("simulacion");

  } catch (error) {
    console.error(
      "Error entrando al portal del cliente:",
      error
    );

    mostrarError(
      "No pudimos recuperar tu información."
    );
  }
}

async function abrirAreaCreditos() {
  setMensajeError("");
  setMensajeInfo("");

  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error) {
      throw error;
    }

    if (!session?.user?.id) {
      ir("loginCliente");
      return;
    }

    const creditos =
      await cargarCreditosContratados(
        session.user.id
      );

    if (creditos.length > 1) {
      ir("misCreditos");
      return;
    }

    if (creditos.length === 1) {
      await abrirCredito(
        creditos[0]
      );

      return;
    }

    await abrirMiSolicitud();
  } catch (error) {
    console.error(
      "Error abriendo créditos:",
      error
    );

    mostrarError(
      "No pudimos recuperar tus créditos."
    );
  }
}

async function abrirMiSolicitud() {
  setMensajeError("");
  setMensajeInfo("");

  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error) {
      throw error;
    }

    if (!session?.user?.id) {
      ir("loginCliente");
      return;
    }

    /*
      1. PRIMERO buscamos una solicitud viva.

      Si existe TRI-000002 DRAFT,
      queremos continuar TRI-000002.

      No queremos abrir TRI-C-000001.
    */
    const viva =
      await cargarSolicitudViva(
        session.user.id
      );

    if (viva?.id) {
      const recuperada =
        await recuperarSolicitud(
          session.user.id
        );

      if (recuperada) {
        return;
      }
    }

    /*
      2. Si NO existe solicitud viva,
      entonces revisamos créditos.
    */
    const creditos =
      await cargarCreditosContratados(
        session.user.id
      );

    if (creditos.length > 1) {
      ir("misCreditos");
      return;
    }

    if (creditos.length === 1) {
      await abrirCredito(
        creditos[0]
      );

      return;
    }

    /*
      3. No tiene solicitud viva
      ni crédito.

      Inicia su primera solicitud.
    */
    limpiarSolicitudEnMemoria();

    ir("simulacion");
  } catch (error) {
    console.error(
      "Error abriendo información del cliente:",
      error
    );

    mostrarError(
      "No pudimos recuperar tu información."
    );
  }
}

  /* =========================================================
     FORM HELPERS
  ========================================================= */

function actualizar(campo, valor) {
  setDatos((prev) => ({
    ...prev,
    [campo]: valor,
  }));

  setMensajeError("");
}


/* =========================================
   CONTRATACIÓN AUTOMÁTICA
========================================= */

async function prepararContratacion() {
  console.log("INICIANDO CONTRATACIÓN");

  try {
    setGuardando(true);
    setMensajeError("");
    setMensajeInfo("");

    /* =========================================
       1. VALIDAR SESIÓN
    ========================================= */

    const {
      data: { session },
      error: errorSession,
    } = await supabase.auth.getSession();

    if (errorSession) {
      throw errorSession;
    }

    if (!session?.user || !session?.access_token) {
      mostrarError(
        "Tu sesión expiró. Inicia sesión nuevamente."
      );
      return false;
    }

    /* =========================================
       2. VALIDAR SOLICITUD
    ========================================= */

    if (!solicitudId) {
      mostrarError(
        "No encontramos la solicitud asociada a tu cuenta."
      );
      return false;
    }

    /* =========================================
       3. VALIDAR CUENTA BANCARIA
    ========================================= */

    if (!datos.banco?.trim()) {
      mostrarError(
        "Ingresa el nombre del banco."
      );
      return false;
    }

    if (!/^\d{18}$/.test(String(datos.clabe || ""))) {
      mostrarError(
        "La CLABE debe contener exactamente 18 dígitos."
      );
      return false;
    }

    /* =========================================
       4. DETERMINAR TITULAR
    ========================================= */

    const titular =
      datos.tipoPersona === "moral"
        ? datos.razonSocial
        : [
            datos.nombre,
            datos.apellidoPaterno,
            datos.apellidoMaterno,
          ]
            .filter(Boolean)
            .join(" ");

    /* =========================================
       5. GUARDAR CUENTA BANCARIA
    ========================================= */

    const { error: errorCuenta } = await supabase
      .from("CuentasBancarias")
      .upsert(
        {
          aplicacion_id: solicitudId,
          titular,
          banco: datos.banco.trim(),
          clabe: datos.clabe,
          ultimos_4: datos.clabe.slice(-4),
          tipo_cuenta: "CLABE",
          uso: "DISPERSION_Y_COBRO",
          verificada: false,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "aplicacion_id,uso",
        }
      );

    if (errorCuenta) {
      console.error(
        "ERROR CUENTA:",
        errorCuenta
      );

      mostrarError(
        `No pudimos guardar la cuenta bancaria: ${errorCuenta.message}`
      );

      return false;
    }

    /* =========================================
       6. PREPARAR EXPEDIENTE / SNAPSHOT
    ========================================= */

    const {
      data: expediente,
      error: errorExpediente,
    } = await supabase.functions.invoke(
      "generar-expediente",
      {
        body: {
          aplicacion_id: solicitudId,
        },
      }
    );

    if (errorExpediente) {
      console.error(
        "EDGE FUNCTION ERROR:",
        errorExpediente
      );

      mostrarError(
        `No pudimos preparar el expediente contractual: ${
          errorExpediente.message ||
          "Error en generar-expediente"
        }`
      );

      return false;
    }

    if (expediente?.error) {
      console.error(
        "ERROR DEL SERVIDOR:",
        expediente.error
      );

      mostrarError(expediente.error);

      return false;
    }

    /* =========================================
       7. GENERAR DOCUMENTOS CONTRACTUALES
       AUTOMÁTICAMENTE
    ========================================= */

    const responseDocumentos = await fetch(
      "/api/generar-documentos-contractuales",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },

        body: JSON.stringify({
          aplicacion_id: solicitudId,
        }),
      }
    );

    const bodyDocumentos =
      await responseDocumentos.json();

    if (!responseDocumentos.ok) {
      console.error(
        "ERROR GENERANDO DOCUMENTOS:",
        bodyDocumentos
      );

      mostrarError(
        bodyDocumentos?.error ||
          `Error ${responseDocumentos.status} generando documentos contractuales.`
      );

      return false;
    }

    console.log(
      "DOCUMENTOS GENERADOS:",
      bodyDocumentos
    );

    /* =========================================
       8. GUARDAR DOCUMENTOS EN EL STATE
    ========================================= */

    const documentosGenerados = {};

    (bodyDocumentos?.documents || []).forEach(
      (documento) => {
        const tipo =
          documento?.tipo ||
          documento?.tipo_documento ||
          documento?.document_type;

        if (tipo) {
          documentosGenerados[tipo] =
            documento;
        }
      }
    );

    setDocumentosContractuales(
      documentosGenerados
    );

    /* =========================================
       9. CAMBIAR SOLICITUD A CONTRACTING
    ========================================= */

    const ahora =
      new Date().toISOString();

    const nuevoHistorial = {
      ...ultimaPantallaPorPaso,
      6: "contratos",
    };

    const datosSeguros = {
      ...datos,
      password: "",
      clabe: "",
    };

    const {
      data: solicitudActualizada,
      error: errorAplicacion,
    } = await supabase
      .from("Aplicaciones")
      .update({
        estado: "CONTRACTING",
        pantalla_actual: "contratos",

        datos_borrador: {
          datos: datosSeguros,
          consentimientos,
          pasoMaximo: 6,
          ultimaPantallaPorPaso:
            nuevoHistorial,
        },

        actualizado_en: ahora,
      })
      .eq("id", solicitudId)
      .select(
        "id, estado, pantalla_actual"
      )
      .single();

    if (errorAplicacion) {
      console.error(
        "ERROR ACTUALIZANDO APLICACIÓN:",
        errorAplicacion
      );

      mostrarError(
        `Los documentos fueron generados, pero no pudimos actualizar la solicitud: ${errorAplicacion.message}`
      );

      return false;
    }

    if (!solicitudActualizada) {
      mostrarError(
        "Supabase no confirmó la actualización de la solicitud."
      );

      return false;
    }

    /* =========================================
       10. ACTUALIZAR FRONTEND
    ========================================= */

    setEstadoSolicitud("CONTRACTING");

    setPasoMaximo(6);

    setUltimaPantallaPorPaso(
      nuevoHistorial
    );

    setMensajeInfo(
      "Tus documentos contractuales fueron preparados correctamente."
    );

    /* =========================================
       11. PASAR DIRECTAMENTE A DOCUMENTOS
    ========================================= */

    ir("contratos");

    console.log(
      "CONTRATACIÓN Y DOCUMENTOS TERMINADOS"
    );

    return true;
  } catch (error) {
    console.error(
      "ERROR PREPARANDO CONTRATACIÓN:",
      error
    );

    mostrarError(
      error?.message ||
        "Ocurrió un error al preparar la contratación."
    );

    return false;
  } finally {
    setGuardando(false);
  }
}

  function actualizarConsentimiento(campo, valor) {
    setConsentimientos((prev) => ({
      ...prev,
      [campo]: valor,
    }));

    setMensajeError("");
  }

async function asegurarSolicitudId() {
  const {
    data: { session },
    error,
  } =
    await supabase.auth.getSession();

  if (error) {
    throw error;
  }

  if (!session?.user?.id) {
    throw new Error(
      "Debes iniciar sesión para continuar."
    );
  }

  return await obtenerOCrearDraft(
    session.user.id
  );
}

  async function seleccionarArchivo(campo, archivo) {
    if (!archivo) return;

    setMensajeError("");
    setMensajeInfo("");

    const tiposPermitidos = ["application/pdf", "image/jpeg", "image/png"];
    const limiteBytes = 15 * 1024 * 1024;

    if (!tiposPermitidos.includes(archivo.type)) {
      mostrarError("El documento debe ser PDF, JPG o PNG.");
      return;
    }

    if (archivo.size > limiteBytes) {
      mostrarError("El documento no puede pesar más de 15 MB.");
      return;
    }

    const documentoAnterior = archivos[campo] || null;

    setArchivos((prev) => ({
      ...prev,
      [campo]: {
        ...documentoAnterior,
        name: archivo.name,
        estado: "UPLOADING",
        observaciones: "",
      },
    }));

    let documentoActualAnterior = null;
    let storagePathNuevo = null;

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        throw new Error("Necesitas iniciar sesión para subir documentos.");
      }

      const aplicacionId = await asegurarSolicitudId();

      /*
        Buscamos la última versión histórica para calcular
        el número de la siguiente versión.
      */
      const { data: ultimaVersion, error: errorVersion } = await supabase
        .from("DocumentosSolicitud")
        .select("id, version, es_actual, estado")
        .eq("aplicacion_id", aplicacionId)
        .eq("tipo_documento", campo)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (errorVersion) throw errorVersion;

      const nuevaVersion = Number(ultimaVersion?.version || 0) + 1;
      documentoActualAnterior = ultimaVersion?.es_actual ? ultimaVersion : null;

      const extension = (archivo.name.split(".").pop() || "pdf")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

      const nombreSeguro = archivo.name
        .replace(/\.[^/.]+$/, "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60);

      storagePathNuevo = `${session.user.id}/${aplicacionId}/${campo}/v${nuevaVersion}_${Date.now()}_${nombreSeguro}.${extension}`;

      /*
        Primero subimos el nuevo archivo. El anterior NO se elimina.
        Así conservamos historial físico en Storage.
      */
      const { error: errorStorage } = await supabase.storage
        .from(DOCUMENTOS_BUCKET)
        .upload(storagePathNuevo, archivo, {
          upsert: false,
          contentType: archivo.type,
        });

      if (errorStorage) throw errorStorage;

      /*
        La versión anterior deja de ser la actual, pero permanece
        intacta en la tabla y en Storage para auditoría.
      */
      if (documentoActualAnterior?.id) {
        const { error: errorAnterior } = await supabase
          .from("DocumentosSolicitud")
          .update({
            es_actual: false,
            updated_at: new Date().toISOString(),
          })
          .eq("id", documentoActualAnterior.id);

        if (errorAnterior) throw errorAnterior;
      }

      const { data: registro, error: errorRegistro } = await supabase
        .from("DocumentosSolicitud")
        .insert({
          aplicacion_id: aplicacionId,
          tipo_documento: campo,
          nombre_archivo: archivo.name,
          storage_path: storagePathNuevo,
          estado: "PENDING",
          observaciones: null,
          revisado_por: null,
          revisado_en: null,
          version: nuevaVersion,
          es_actual: true,
          reemplaza_documento_id: documentoActualAnterior?.id || null,
          subido_por: session.user.id,
          subido_en: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select(
          "id, tipo_documento, nombre_archivo, storage_path, estado, observaciones, version, subido_en"
        )
        .single();

      if (errorRegistro) {
        /*
          Si algo falla al crear la nueva fila, tratamos de restaurar
          la versión anterior como actual para no dejar el expediente
          sin documento vigente.
        */
        if (documentoActualAnterior?.id) {
          await supabase
            .from("DocumentosSolicitud")
            .update({ es_actual: true })
            .eq("id", documentoActualAnterior.id);
        }

        throw errorRegistro;
      }

setArchivos((prev) => ({
  ...prev,
  [campo]: {
    id: registro.id,
    name: registro.nombre_archivo,
    storagePath: registro.storage_path,
    estado: registro.estado,
    observaciones:
      registro.observaciones || "",
    version: registro.version,
    subidoEn: registro.subido_en,
    remoto: true,
  },
}));

/*
  Si el cliente acaba de sustituir un documento
  rechazado, comprobamos si todavía queda algún
  documento vigente REJECTED.

  Sólo cuando ya no quede ninguno regresamos la
  solicitud a IN_ANALYSIS.
*/
if (
  documentoActualAnterior?.estado ===
  "REJECTED"
) {
  const {
    data: rechazadosRestantes,
    error: errorRechazados,
  } = await supabase
    .from("DocumentosSolicitud")
    .select("id")
    .eq("aplicacion_id", aplicacionId)
    .eq("es_actual", true)
    .eq("estado", "REJECTED")
    .limit(1);

  if (errorRechazados) {
    throw errorRechazados;
  }

  /*
    Si éste era el último documento rechazado,
    devolvemos el expediente a análisis.
  */
if (
  !rechazadosRestantes ||
  rechazadosRestantes.length === 0
) {
  const ahora =
    new Date().toISOString();

  const {
    error: errorSolicitud,
  } = await supabase
    .from("Aplicaciones")
    .update({
      estado: "IN_ANALYSIS",
      pantalla_actual: "enRevision",
      actualizado_en: ahora,
    })
    .eq("id", aplicacionId);

  if (errorSolicitud) {
    throw errorSolicitud;
  }

  /*
    Conservamos explícitamente la MISMA
    solicitud que acabamos de actualizar.
  */
  setSolicitudId(aplicacionId);

  setEstadoSolicitud(
    "IN_ANALYSIS"
  );

  setPantalla(
    "enRevision"
  );

  setPasoMaximo((prev) =>
    Math.max(prev, 3)
  );

  setMensajeInfo(
    "Documento corregido y enviado nuevamente a revisión."
  );

  return;
}
}

setMensajeInfo(
  "Documento cargado y enviado a revisión."
);

} catch (error) {
  console.error(
    "Error subiendo documento:",
    error
  );

  /*
    Si el archivo alcanzó a subirse a Storage
    pero falló el registro, intentamos limpiar
    únicamente la nueva versión fallida.
  */
  if (storagePathNuevo) {
    try {
      await supabase.storage
        .from(DOCUMENTOS_BUCKET)
        .remove([storagePathNuevo]);
    } catch (cleanupError) {
      console.error(
        "No se pudo limpiar el archivo fallido:",
        cleanupError
      );
    }
  }

  setArchivos((prev) => {
    const copia = { ...prev };

    if (documentoAnterior) {
      copia[campo] =
        documentoAnterior;
    } else {
      delete copia[campo];
    }

    return copia;
  });

  mostrarError(
    error?.message ||
      "No se pudo subir el documento. Intenta nuevamente."
  );
}
}


  function mostrarError(texto) {
    setMensajeError(texto);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function normalizarRFC(valor) {
  return String(valor || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function normalizarCURP(valor) {
  return String(valor || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function rfcPersonaFisicaValido(valor) {
  const rfc = normalizarRFC(valor);

  return /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/.test(rfc);
}

function rfcPersonaMoralValido(valor) {
  const rfc = normalizarRFC(valor);

  return /^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/.test(rfc);
}

function curpValida(valor) {
  const curp = normalizarCURP(valor);

  return /^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/.test(curp);
}

  // Reglas del formulario público actual. Los datos mínimos conservan
  // obligatoriedad aunque un administrador los marque ocultos.
  function requisitoExigido(clave, obligatorioBase = true) {
    return reglaPortal(reglasPortal, clave, obligatorioBase) === 'OBLIGATORIO';
  }
  function faltaDato(clave, valor, obligatorioBase = true) {
    return requisitoExigido(clave, obligatorioBase) && !String(valor ?? '').trim();
  }

  function documentoExiste(nombre) {
    const documento = archivos[nombre];

    return Boolean(
      documento &&
        documento.estado !== "UPLOADING" &&
        documento.estado !== "REJECTED"
    );
  }

  function obtenerNombreSolicitud() {
    if (datos.tipoPersona === "moral") {
      return datos.razonSocial.trim();
    }

    return `${datos.nombre} ${datos.apellidoPaterno} ${datos.apellidoMaterno}`.trim();
  }

  /* =========================================================
     VALIDACIONES
  ========================================================= */

  function validarSimulacion() {
    if (estadoCatalogo !== "listo") return;
    const productoWeb = productosWeb.find(({ version_id }) => version_id === datos.productoVersionId);
    const error = validarCondicionesProducto(productoWeb, datos);
    if (error) {
      mostrarError(error);
      return;
    }
    ir("tipoPersona");
  }

function validarTipoPersona() {
  if (!datos.tipoPersona) {
    mostrarError(
      "Selecciona si la solicitud corresponde a Persona Física o Persona Moral."
    );
    return;
  }

  if (!usuario?.id) {
    mostrarError(
      "Necesitas iniciar sesión para continuar."
    );

    ir("loginCliente");
    return;
  }

  ir("consentimientos");
}

  function validarConsentimientos() {
    const completos = Object.values(consentimientos).every(Boolean);

    if (!completos) {
      mostrarError(
        "Debes aceptar todas las autorizaciones obligatorias."
      );
      return;
    }

    ir("datosSolicitante");
  }

async function validarDatosSolicitante() {
  if (datos.tipoPersona === "fisica") {
    if (
      faltaDato('nombre', datos.nombre) ||
      faltaDato('apellidoPaterno', datos.apellidoPaterno) ||
      faltaDato('curp', datos.curp) ||
      faltaDato('rfc', datos.rfc) ||
      faltaDato('fechaNacimiento', datos.nacimiento) ||
      faltaDato('estadoCivil', datos.estadoCivil)
    ) {
      mostrarError(
        "Completa todos los datos obligatorios de la Persona Física."
      );
      return;
    }

    const curpNormalizada =
      normalizarCURP(datos.curp);

    const rfcNormalizado =
      normalizarRFC(datos.rfc);

    if (curpNormalizada && !curpValida(curpNormalizada)) {
      mostrarError(
        "La CURP debe contener 18 caracteres y tener un formato válido."
      );
      return;
    }

    if (rfcNormalizado && !rfcPersonaFisicaValido(rfcNormalizado)) {
      mostrarError(
        "El RFC de Persona Física debe contener 13 caracteres y tener un formato válido."
      );
      return;
    }

    /*
      Dejamos los identificadores normalizados
      antes de continuar.
    */
    setDatos((prev) => ({
      ...prev,
      curp: curpNormalizada,
      rfc: rfcNormalizado,
    }));

    if (
      datos.estadoCivil === "Casado" &&
      faltaDato('regimenMatrimonial', datos.regimenMatrimonial)
    ) {
      mostrarError(
        "Selecciona el régimen matrimonial."
      );
      return;
    }

    if (
      datos.estadoCivil === "Casado" &&
      datos.regimenMatrimonial === "Sociedad conyugal"
    ) {
      if (
        faltaDato('conyugeNombre', datos.conyugeNombre) ||
        faltaDato('conyugeCurp', datos.conyugeCurp) ||
        faltaDato('conyugeRfc', datos.conyugeRfc)
      ) {
        mostrarError(
          "Completa la información del cónyuge."
        );
        return;
      }

      if (
        !curpValida(datos.conyugeCurp)
      ) {
        mostrarError(
          "La CURP del cónyuge no tiene un formato válido."
        );
        return;
      }

      if (
        datos.conyugeRfc && !rfcPersonaFisicaValido(
          datos.conyugeRfc
        )
      ) {
        mostrarError(
          "El RFC del cónyuge no tiene un formato válido."
        );
        return;
      }
    }
  }

  if (datos.tipoPersona === "moral") {
    if (
      faltaDato('razonSocial', datos.razonSocial) ||
      faltaDato('rfcEmpresa', datos.rfcEmpresa) ||
      faltaDato('fechaConstitucion', datos.fechaConstitucion) ||
      faltaDato('actividadEconomica', datos.actividadEconomica) ||
      faltaDato('representanteLegal', datos.representanteLegal) ||
      faltaDato('propietarioReal', datos.propietarioReal)
    ) {
      mostrarError(
        "Completa todos los datos obligatorios de la Persona Moral."
      );
      return;
    }

    const rfcNormalizado =
      normalizarRFC(
        datos.rfcEmpresa
      );

    if (
      rfcNormalizado && !rfcPersonaMoralValido(
        rfcNormalizado
      )
    ) {
      mostrarError(
        "El RFC de Persona Moral debe contener 12 caracteres y tener un formato válido."
      );
      return;
    }

    setDatos((prev) => ({
      ...prev,
      rfcEmpresa:
        rfcNormalizado,
    }));
  }

  if (datos.tipoPersona === "fisica") {
    await guardarPerfilUsuario({
      nombre: datos.nombre,
      apellidoPaterno: datos.apellidoPaterno,
      apellidoMaterno: datos.apellidoMaterno,
    });
  }

  ir("pep");
}

  async function validarPep() {
    if (datos.esPep !== "si" && datos.esPep !== "no") {
      mostrarError(
        "Selecciona si eres o puedes ser una Persona Políticamente Expuesta."
      );
      return;
    }

    if (!datos.declaracionPepAceptada) {
      mostrarError(
        "Confirma que la declaración PEP proporcionada es verdadera."
      );
      return;
    }

    if (datos.esPep === "si" && !datos.tipoPep) {
      mostrarError(
        "Selecciona el supuesto de Persona Políticamente Expuesta que corresponda."
      );
      return;
    }

    if (datos.esPep === "si" && !datos.detallePep.trim()) {
      mostrarError(
        "Describe brevemente el cargo, relación o vínculo PEP."
      );
      return;
    }

    try {
      const aplicacionId = await asegurarSolicitudId();
      const fechaDeclaracion = new Date().toISOString();
      const tipoPep = datos.esPep === "no" ? "NO_PEP" : datos.tipoPep;

      const { error } = await supabase
        .from("Aplicaciones")
        .update({
          es_pep: datos.esPep === "si",
          tipo_pep: tipoPep,
          detalle_pep:
            datos.esPep === "si" ? datos.detallePep.trim() : null,
          declaracion_pep_aceptada: true,
          declaracion_pep_fecha: fechaDeclaracion,
          actualizado_en: fechaDeclaracion,
        })
        .eq("id", aplicacionId);

      if (error) throw error;

      setDatos((prev) => ({
        ...prev,
        tipoPep,
        detallePep: prev.esPep === "si" ? prev.detallePep : "",
        declaracionPepFecha: fechaDeclaracion,
      }));

      ir("documentosIdentidad");
    } catch (error) {
      console.error("Error guardando declaración PEP:", error);
      mostrarError(
        error?.message || "No se pudo guardar la declaración PEP."
      );
    }
  }

  function validarDocumentosIdentidad() {
    if (datos.tipoPersona === "fisica") {
      const requeridos = [
        "pfIneFrente",
        "pfIneReverso",
        "pfComprobanteDomicilio",
        "pfCsf",
        "pfCaratulaBancaria",
        "pfSolicitudKyc",
        "pfAutorizacionBuro",
      ];

      const falta = requeridos.some(
        (nombre) => requisitoExigido(nombre) && !documentoExiste(nombre)
      );

      if (falta) {
        mostrarError(
          "Carga todos los documentos obligatorios de Persona Física."
        );
        return;
      }

      if (
        datos.estadoCivil === "Casado" &&
        datos.regimenMatrimonial === "Sociedad conyugal" &&
        ((requisitoExigido('conyugeIne') && !documentoExiste("conyugeIne")) ||
          (requisitoExigido('conyugeCsf') && !documentoExiste("conyugeCsf")))
      ) {
        mostrarError(
          "Carga los documentos obligatorios del cónyuge."
        );
        return;
      }
    }

    if (datos.tipoPersona === "moral") {
      const requeridos = [
        "pmActaConstitutiva",
        "pmPoderes",
        "pmComprobanteDomicilio",
        "pmCaratulaBancaria",
        "pmIdRepresentante",
        "pmCsfRepresentante",
        "pmIdPropietario",
        "pmCsfPropietario",
      ];

      if (
        requeridos.some((nombre) => requisitoExigido(nombre) && !documentoExiste(nombre))
      ) {
        mostrarError(
          "Carga todos los documentos obligatorios de Persona Moral."
        );
        return;
      }
    }

    ir("domicilio");
  }

  function validarDomicilio() {
    if (
      faltaDato('calle', datos.calle) ||
      faltaDato('numeroExterior', datos.numeroExterior) ||
      faltaDato('colonia', datos.colonia) ||
      faltaDato('codigoPostal', datos.cp) ||
      faltaDato('municipio', datos.municipio) ||
      faltaDato('estado', datos.estado)
    ) {
      mostrarError("Completa todos los datos del domicilio.");
      return;
    }

    if (datos.cp && !/^\d{5}$/.test(datos.cp)) {
      mostrarError("El código postal debe contener 5 dígitos.");
      return;
    }

    ir("ingresos");
  }

  function validarIngresos() {
    if (datos.tipoPersona === "fisica") {
      if (
        faltaDato('ocupacion', datos.ocupacion) ||
        faltaDato('empresaActividad', datos.empresaActividad) ||
        faltaDato('antiguedad', datos.antiguedad) ||
        (requisitoExigido('ingreso') && !esNumeroPositivo(datos.ingreso))
      ) {
        mostrarError(
          "Completa la información de actividad e ingresos."
        );
        return;
      }
    }

    if (
      datos.tipoPersona === "moral" &&
      requisitoExigido('ventasMensuales') && !esNumeroPositivo(datos.ventasMensuales)
    ) {
      mostrarError(
        "Ingresa las ventas mensuales aproximadas."
      );
      return;
    }

    ir("documentosFinancieros");
  }

  function validarDocumentosFinancieros() {
    if (requisitoExigido('estadosCuenta') && !documentoExiste("estadosCuenta")) {
      mostrarError(
        "Carga los estados de cuenta para continuar."
      );
      return;
    }

    if (
      datos.tipoPersona === "moral" &&
      requisitoExigido('estadosFinancieros') && !documentoExiste("estadosFinancieros")
    ) {
      mostrarError(
        "Carga los estados financieros de la empresa."
      );
      return;
    }

    ir("solicitud");
  }

// Comprobacion adicional de campos marcados OBLIGATORIOS desde
// Configuracion > Portal de clientes > Formulario publico actual.
// Solo se evalúan campos realmente presentes en este formulario.
function validarCamposConfigurados() {
  if (!reglasPortal) return true;
  const documentos = new Set([
    'pfIneFrente','pfIneReverso','pfComprobanteDomicilio','pfCsf',
    'pfCaratulaBancaria','pfSolicitudKyc','pfAutorizacionBuro',
    'conyugeIne','conyugeCsf','pmActaConstitutiva','pmPoderes',
    'pmComprobanteDomicilio','pmCaratulaBancaria','pmIdRepresentante',
    'pmCsfRepresentante','pmIdPropietario','pmCsfPropietario',
    'estadosCuenta','comprobanteIngresos','declaraciones','estadosFinancieros'
  ]);
  const datosExistentes = new Set([
    'nombre','apellidoPaterno','apellidoMaterno','rfc','curp',
    'fechaNacimiento','estadoCivil','regimenMatrimonial','dependientes',
    'conyugeNombre','conyugeCurp','conyugeRfc','razonSocial','rfcEmpresa',
    'fechaConstitucion','actividadEconomica','giroMercantil',
    'nacionalidadEmpresa','representanteLegal','rfcRepresentante',
    'curpRepresentante','propietarioReal','rfcPropietarioReal',
    'calle','numeroExterior','colonia','codigoPostal','municipio',
    'estado','ocupacion','empresaActividad','antiguedad','ingreso',
    'ventasMensuales','montoSolicitado','plazoSolicitado','destino'
  ]);
  const alias = { fechaNacimiento: 'nacimiento', codigoPostal: 'cp' };
  for (const [campo] of Object.entries(reglasPortal)) {
    if (!requisitoExigido(campo, false)) continue;
    if (campo.startsWith('conyuge') &&
      !(datos.estadoCivil === 'Casado' && datos.regimenMatrimonial === 'Sociedad conyugal')) continue;
    // Los documentos de garantías/etapas posteriores no se exigen al enviar la solicitud inicial.
    if (documentos.has(campo)) {
      if (datos.tipoPersona === 'fisica' && campo.startsWith('pm')) continue;
      if (datos.tipoPersona === 'moral' && (campo.startsWith('pf') || campo.startsWith('conyuge'))) continue;
      if (!documentoExiste(campo)) {
        mostrarError('Falta un documento obligatorio configurado: ' + campo);
        return false;
      }
    } else if (datosExistentes.has(campo)) {
      const valor = datos[alias[campo] || campo];
      if (!String(valor ?? '').trim()) {
        mostrarError('Completa el dato obligatorio configurado: ' + campo);
        return false;
      }
    }
  }
  return true;
}

function validarSolicitud() {
  if (!validarCamposConfigurados()) return;
  if (
    !esNumeroPositivo(datos.montoSolicitado) ||
    !esNumeroPositivo(datos.plazoSolicitado) ||
    faltaDato('destino', datos.destino)
  ) {
    mostrarError(
      "Completa monto, plazo y destino del crédito."
    );
    return;
  }

  ir("revision");
}

  function validarTipoCredito() {
    if (!datos.tipoCredito) {
      mostrarError(
        "Selecciona la estructura de la operación."
      );
      return;
    }

    if (datos.tipoCredito === "con") {
      ir("garantia");
      return;
    }

    ir("revision");
  }

  function validarGarantia() {
    if (!datos.tipoGarantia) {
      mostrarError("Selecciona el tipo de garantía.");
      return;
    }

    if (datos.tipoGarantia === "Obligado solidario") {
      ir("obligado");
      return;
    }

    if (
      !datos.descripcionGarantia.trim() ||
      !esNumeroPositivo(datos.valorGarantia)
    ) {
      mostrarError(
        "Completa la descripción y valor de la garantía."
      );
      return;
    }

    if (!documentoExiste("garantiaDocumentacion")) {
      mostrarError(
        "Carga la documentación de la garantía."
      );
      return;
    }

ir("revision");
  }

  function validarObligado() {
    if (
      !datos.garanteNombre.trim() ||
      !datos.garanteRfc.trim() ||
      !datos.garanteTelefono.trim() ||
      !datos.garanteCorreo.trim()
    ) {
      mostrarError(
        "Completa la información del obligado solidario."
      );
      return;
    }

    if (!emailValido(datos.garanteCorreo)) {
      mostrarError(
        "Ingresa un correo válido para el obligado solidario."
      );
      return;
    }

ir("revision");
  }

  /* =========================================================
     CUENTA
  ========================================================= */

  async function crearCuenta() {
    setMensajeError("");
    setMensajeInfo("");

    if (
      !datos.celular.trim() ||
      !datos.correo.trim() ||
      !datos.password
    ) {
      mostrarError(
        "Completa celular, correo y contraseña."
      );
      return;
    }

    if (!emailValido(datos.correo)) {
      mostrarError("Ingresa un correo electrónico válido.");
      return;
    }

    if (datos.password.length < 8) {
      mostrarError(
        "La contraseña debe tener al menos 8 caracteres."
      );
      return;
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: datos.correo,
        password: datos.password,

        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        console.error(error);

        mostrarError(
          error.message ||
            "No pudimos crear la cuenta. Si ya existe, inicia sesión."
        );
        return;
      }

if (data?.session) {
  setUsuario(
    data.session.user
  );

  setDatos((prev) => ({
    ...prev,
    correo:
      data.session.user.email ||
      prev.correo,
    password: "",
  }));

  ir("simulacion");
  return;
}

setMensajeInfo(
  "Te enviamos un correo para confirmar tu cuenta."
);

ir("confirmarCorreo", {
  conservarMensajeInfo: true,
});
    } catch (error) {
      console.error(error);
      mostrarError("No pudimos crear la cuenta.");
    }
  }

  function limpiarSolicitudEnMemoria() {
  setSolicitudId(null);
  setFolio("");
  setEstadoSolicitud("DRAFT");

  setRequiereGarantia(null);
  setTipoGarantiaSolicitada("");
  setGarantiaSolicitadaEn(null);

  setPasoMaximo(1);

  setUltimaPantallaPorPaso({
    1: "simulacion",
    2: "tipoPersona",
    3: "enRevision",
    4: "garantia",
    5: "oferta",
    6: "cuentaBanco",
  });

  setConsentimientos({
    privacidad: false,
    buro: false,
    tratamiento: false,
    identidad: false,
  });

setArchivos({});
setDocumentosContractuales({});

setCreditoActivoInfo({
  credito: null,
  calendario: [],
  pagos: [],
  proximoPago: null,
});

setDatos({
    productoVersionId: "",
    montoSolicitado: "",
    plazoSolicitado: "",
    destino: "",

    tipoPersona: "",

    celular: "",
    correo: "",
    password: "",

    nombre: "",
    apellidoPaterno: "",
    apellidoMaterno: "",
    curp: "",
    rfc: "",
    nacimiento: "",
    estadoCivil: "",
    regimenMatrimonial: "",
    dependientes: "",

    conyugeNombre: "",
    conyugeCurp: "",
    conyugeRfc: "",

    razonSocial: "",
    rfcEmpresa: "",
    fechaConstitucion: "",
    actividadEconomica: "",
    giroMercantil: "",
    nacionalidadEmpresa: "Mexicana",

    representanteLegal: "",
    rfcRepresentante: "",
    curpRepresentante: "",

    propietarioReal: "",
    rfcPropietarioReal: "",

    esPep: "",
    tipoPep: "",
    detallePep: "",
    declaracionPepAceptada: false,
    declaracionPepFecha: "",

    calle: "",
    numeroExterior: "",
    colonia: "",
    cp: "",
    municipio: "",
    estado: "",

    ocupacion: "",
    empresaActividad: "",
    antiguedad: "",
    ingreso: "",
    ventasMensuales: "",
    frecuenciaPago: "",

    tipoCredito: "",
    tipoGarantia: "",
    descripcionGarantia: "",
    valorGarantia: "",

    garanteNombre: "",
    garanteTelefono: "",
    garanteCorreo: "",
    garanteRfc: "",

    banco: "",
    clabe: "",
    fechaPrimerPago: "",

    montoAprobado: "10000",
    plazoAprobado: "6",
    tasaAprobada: "55",
    tasaMoratoriaAprobada: "73.5",
    comisionAprobada: "3",
    catAprobado: "",
  });

  localStorage.removeItem(
    "trisal_solicitud_borrador"
  );
}

  async function cerrarSesion() {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error(
        "Error cerrando sesión:",
        error
      );
    }

    setUsuario(null);

    limpiarSolicitudEnMemoria();

    ir("inicio");
  }


/* =========================================================
   ENVIAR SOLICITUD
========================================================= */

async function guardarSolicitudSupabase() {
  setMensajeError("");
  setGuardando(true);

  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    if (!session?.user?.id) {
      setGuardando(false);

      mostrarError(
        "Necesitas iniciar sesión para enviar tu solicitud."
      );

      ir("loginCliente");
      return;
    }

    /* =====================================================
       VALIDACIONES
    ===================================================== */
    if (!identidadMinimaCompleta(datos)) {
      mostrarError("Completa los datos de identidad del solicitante antes de enviar.");
      return;
    }

    if (
      !esNumeroPositivo(
        datos.montoSolicitado
      ) ||
      !esNumeroPositivo(
        datos.plazoSolicitado
      )
    ) {
      setGuardando(false);

      mostrarError(
        "Monto y plazo deben contener valores válidos."
      );

      return;
    }

    /*
      IMPORTANTE:

      Ya NO creamos una Aplicaciones aquí.

      obtenerOCrearDraft() es el único lugar
      autorizado para buscar/crear el DRAFT.
    */

const aplicacionId =
  await obtenerOCrearDraft(
    session.user.id
  );

if (!aplicacionId) {
  throw new Error(
    "No se pudo obtener la solicitud."
  );
}

    const datosSeguros = {
      ...datos,
      password: "",
    };

    const ahora =
      new Date().toISOString();

    /* =====================================================
       CONVERTIR DRAFT → SUBMITTED
    ===================================================== */

    const payloadFinal = {
      tipo_persona:
        datos.tipoPersona || null,

      nombre:
        obtenerNombreSolicitud() ||
        null,

      correo:
        datos.correo ||
        session.user.email ||
        null,

      celular:
        datos.celular || null,

      monto:
        numeroObligatorio(
          datos.montoSolicitado
        ),

      plazo:
        numeroObligatorio(
          datos.plazoSolicitado
        ),

      destino:
        datos.destino || null,

      ingreso:
        datos.tipoPersona ===
        "fisica"
          ? numeroONull(
              datos.ingreso
            )
          : numeroONull(
              datos.ventasMensuales
            ),

      /*
        El cliente ya NO determina
        si el crédito lleva garantía.

        Esa decisión pertenece
        al análisis crediticio.
      */
      tipo_credito:
        null,

      tipo_garantia:
        null,

      es_pep:
        datos.esPep === "si"
          ? true
          : datos.esPep === "no"
          ? false
          : null,

      tipo_pep:
        datos.esPep === "no"
          ? "NO_PEP"
          : datos.tipoPep || null,

      detalle_pep:
        datos.esPep === "si"
          ? datos.detallePep || null
          : null,

      declaracion_pep_aceptada:
        Boolean(
          datos.declaracionPepAceptada
        ),

      declaracion_pep_fecha:
        datos.declaracionPepFecha ||
        null,

      estado:
        "SUBMITTED",

      pantalla_actual:
        "enRevision",

      datos_borrador: {
        datos:
          datosSeguros,

        consentimientos,

        pasoMaximo:
          Math.max(
            pasoMaximo,
            3
          ),

        ultimaPantallaPorPaso: {
          ...ultimaPantallaPorPaso,
          3: "enRevision",
        },
      },

      actualizado_en:
        ahora,
    };

    /* =====================================================
       ACTUALIZAR LA MISMA SOLICITUD
    ===================================================== */

    const {
      data: solicitudEnviada,
      error: updateError,
    } = await supabase
      .from("Aplicaciones")
      .update(
        payloadFinal
      )
      .eq(
        "id",
        aplicacionId
      )
      .eq(
        "user_id",
        session.user.id
      )
      /*
        Esta protección evita que accidentalmente
        volvamos a "enviar" una solicitud que ya
        dejó de ser DRAFT.
      */
      .eq(
        "estado",
        "DRAFT"
      )
      .select(
        `
        id,
        folio,
        estado,
        pantalla_actual,
        actualizado_en
        `
      )
      .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    /*
      Si no actualizó ninguna fila,
      la solicitud probablemente ya fue
      enviada por otra ejecución/click.
    */
    if (!solicitudEnviada) {
      const {
        data: existente,
        error: existenteError,
      } = await supabase
        .from("Aplicaciones")
        .select(
          `
          id,
          folio,
          estado,
          pantalla_actual
          `
        )
        .eq(
          "id",
          aplicacionId
        )
        .eq(
          "user_id",
          session.user.id
        )
        .maybeSingle();

      if (existenteError) {
        throw existenteError;
      }

      if (
        existente &&
        existente.estado !== "DRAFT"
      ) {
        setSolicitudId(
          existente.id
        );

        if (existente.folio) {
          setFolio(
            existente.folio
          );
        }

        setEstadoSolicitud(
          existente.estado
        );

        /*
          Recuperamos desde BD para que
          ella decida la pantalla correcta.
        */
        await recuperarSolicitud(
          session.user.id
        );

        setGuardando(false);
        return;
      }

      throw new Error(
        "No pudimos confirmar el envío de la solicitud."
      );
    }

    /* =====================================================
       ACTUALIZAR REACT
    ===================================================== */

    setSolicitudId(
      solicitudEnviada.id
    );

    if (
      solicitudEnviada.folio
    ) {
      setFolio(
        solicitudEnviada.folio
      );
    }

    setEstadoSolicitud(
      "SUBMITTED"
    );

    setPasoMaximo(
      (prev) =>
        Math.max(
          prev,
          3
        )
    );

    setUltimaPantallaPorPaso(
      (prev) => ({
        ...prev,
        3: "enRevision",
      })
    );

    localStorage.removeItem(
      "trisal_solicitud_borrador"
    );

    setGuardando(false);

    ir("enRevision");
  } catch (error) {
    console.error(
      "Error enviando solicitud:",
      error
    );

    setGuardando(false);

    mostrarError(
      error?.message ||
        "Ocurrió un error al enviar la solicitud."
    );
  }
}

  /* =========================================================
     OFERTA DEMO
  ========================================================= */

  const pagoOferta = useMemo(() => {
    return calcularPago(
      numeroObligatorio(datos.montoAprobado),
      numeroObligatorio(datos.tasaAprobada),
      numeroObligatorio(datos.plazoAprobado)
    );
  }, [
    datos.montoAprobado,
    datos.tasaAprobada,
    datos.plazoAprobado,
  ]);

async function abrirDocumento(tipo) {
  try {
    setMensajeError("");

    /*
      solicitudId es el ID real de public.Aplicaciones.
      Ejemplo:
      e04a3436-496f-4990-b22c-fcfc52cb9743
    */
    if (!solicitudId) {
      mostrarError(
        "No encontramos la solicitud actual."
      );
      return;
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    if (!session?.access_token) {
      mostrarError(
        "Tu sesión expiró. Inicia sesión nuevamente."
      );
      return;
    }

    console.log(
      "ABRIENDO DOCUMENTO CONTRACTUAL:",
      {
        aplicacion_id: solicitudId,
        tipo_documento: tipo,
      }
    );

    const response = await fetch(
      "/api/abrir-documento-contractual",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },

        body: JSON.stringify({
          aplicacion_id: solicitudId,
          tipo_documento: tipo,
        }),
      }
    );

    let body = null;

    try {
      body = await response.json();
    } catch {
      body = null;
    }

    console.log(
      "RESPUESTA ABRIR DOCUMENTO:",
      {
        status: response.status,
        tipo,
        solicitudId,
        body,
      }
    );

    if (!response.ok || !body?.ok) {
      throw new Error(
        body?.error ||
          `No pudimos abrir el documento (${response.status}).`
      );
    }

    const url =
      body?.document?.url;

    if (!url) {
      throw new Error(
        "El servidor no devolvió el enlace del documento."
      );
    }

    window.location.assign(url);
  } catch (error) {
    console.error(
      "ERROR ABRIENDO DOCUMENTO:",
      error
    );

    mostrarError(
      error?.message ||
        "No pudimos abrir el documento."
    );
  }
}


  // El catalogo existente portal_obtener_requisitos proviene del
  // editor "Formulario publico actual" de Operaciones / Configuracion.
  const [reglasPortal, setReglasPortal] = useState(null);
  useEffect(() => {
    let vigente = true;
    const tipo = datos.tipoPersona;
    if (!['fisica', 'moral'].includes(tipo)) { setReglasPortal(null); return; }
    setReglasPortal(null);
    supabase.rpc('portal_obtener_requisitos', {
      p_codigo: 'TRISAL', p_tipo_persona: tipo
    }).then(({ data, error }) => {
      if (!vigente) return;
      if (error || !Array.isArray(data) || data.length === 0) return;
      const reglas = {};
      for (const r of data) {
        if (typeof r.clave === 'string' && r.clave.length < 90)
          reglas[r.clave] = { visible: r.visible !== false, obligatorio: r.obligatorio === true };
      }
      setReglasPortal(reglas);
    }).catch(() => {});
    return () => { vigente = false; };
  }, [datos.tipoPersona]);

  if (cargandoSesion) {
    return (
      <div className="app">
        <style>{css}</style>

        <div className="loadingScreen">
          <strong>TRISAL</strong>
          <span>Cargando tu información...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <style>{css}</style>

<Header
  ir={ir}
  usuario={usuario}
  perfilUsuario={perfilUsuario}
  datos={datos}
  estadoSolicitud={estadoSolicitud}
  creditosContratados={creditosContratados}
  abrirMiSolicitud={abrirAreaCreditos}
  iniciarNuevaSolicitud={iniciarNuevaSolicitud}
  cerrarSesion={cerrarSesion}
  menuMovil={menuMovil}
  setMenuMovil={setMenuMovil}
  legalAbierto={legalAbierto}
  setLegalAbierto={setLegalAbierto}
/>

      <main className="container">
        <RequisitosPortalContext.Provider value={{ reglas: reglasPortal }}>
        {mensajeError && (
          <div className="globalError">
            <strong>Revisa la información</strong>
            <span>{mensajeError}</span>
          </div>
        )}

        {mensajeInfo && (
          <div className="globalInfo">{mensajeInfo}</div>
        )}

{pantalla === "inicio" && (
<Inicio
  ir={ir}
  producto={producto}
  usuario={usuario}
  creditosContratados={
    creditosContratados
  }
  solicitudViva={
    solicitudViva
  }
  abrirMiSolicitud={
    abrirMiSolicitud
  }
  iniciarNuevaSolicitud={
    iniciarNuevaSolicitud
  }
/>
)}

{pantalla === "producto" && (
  <Producto
    producto={producto}
    ir={ir}
    usuario={usuario}
    abrirMiSolicitud={abrirMiSolicitud}
  />
)}

{pantalla === "comoFunciona" && (
  <ComoFunciona
    ir={ir}
    usuario={usuario}
    abrirMiSolicitud={abrirMiSolicitud}
  />
)}

        {pantalla === "simulacion" && (
          <Simulacion
            datos={datos}
            actualizar={actualizar}
            continuar={validarSimulacion}
            productosWeb={productosWeb}
            estadoCatalogo={estadoCatalogo}
            recargarCatalogo={() => setIntentoCatalogo((intento) => intento + 1)}
            seleccionarProducto={(versionId) => setDatos((prev) => ({
              ...prev,
              productoVersionId: versionId,
              montoSolicitado: "",
              plazoSolicitado: "",
            }))}
            trackerProps={{
              pasoActual: 1,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "tipoPersona" && (
          <TipoPersona
            datos={datos}
            actualizar={actualizar}
            continuar={validarTipoPersona}
regresar={() => regresarA("simulacion")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

{pantalla === "registro" && (
  <Registro
    datos={datos}
    actualizar={actualizar}
    crearCuenta={crearCuenta}
    ir={ir}
    regresar={() =>
      regresarA("inicio")
    }
  />
)}

{pantalla === "loginCliente" && (
  <LoginCliente
    ir={ir}
    entrarPortalCliente={entrarPortalCliente}
    cambiarEstadoRecuperacion={cambiarEstadoRecuperacion}
  />
)}

        {pantalla === "confirmarCorreo" && (
          <ConfirmarCorreo
            datos={datos}
            ir={ir}
            recuperarSolicitud={recuperarSolicitud}
          />
        )}

        {pantalla === "consentimientos" && (
          <Consentimientos
            consentimientos={consentimientos}
            actualizar={actualizarConsentimiento}
            continuar={validarConsentimientos}
regresar={() =>
  regresarA("tipoPersona")
}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "datosSolicitante" && (
          <DatosSolicitante
            datos={datos}
            actualizar={actualizar}
            continuar={validarDatosSolicitante}
            regresar={() => regresarA("consentimientos")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "pep" && (
          <DeclaracionPep
            datos={datos}
            actualizar={actualizar}
            continuar={validarPep}
            regresar={() => regresarA("datosSolicitante")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "documentosIdentidad" && (
          <DocumentosIdentidad
            datos={datos}
            archivos={archivos}
            seleccionarArchivo={seleccionarArchivo}
            continuar={validarDocumentosIdentidad}
            regresar={() => regresarA("pep")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "domicilio" && (
          <Domicilio
            datos={datos}
            actualizar={actualizar}
            continuar={validarDomicilio}
            regresar={() => regresarA("documentosIdentidad")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "ingresos" && (
          <Ingresos
            datos={datos}
            actualizar={actualizar}
            continuar={validarIngresos}
            regresar={() => regresarA("domicilio")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "documentosFinancieros" && (
          <DocumentosFinancieros
            datos={datos}
            archivos={archivos}
            seleccionarArchivo={seleccionarArchivo}
            continuar={validarDocumentosFinancieros}
            regresar={() => regresarA("ingresos")}
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "solicitud" && (
          <Solicitud
            datos={datos}
            actualizar={actualizar}
            continuar={validarSolicitud}
            regresar={() =>
              regresarA("documentosFinancieros")
            }
            trackerProps={{
              pasoActual: 2,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

        {pantalla === "tipoCredito" && (
          <TipoCredito
            datos={datos}
            actualizar={actualizar}
            continuar={validarTipoCredito}
            regresar={() => regresarA("solicitud")}
            trackerProps={{
              pasoActual: 3,
              pasoMaximo,
              navegarPorTracker,
              estadoSolicitud,
            }}
          />
        )}

{pantalla === "garantia" &&
  requiereGarantia === true && (
    <Garantia
      datos={datos}
      actualizar={actualizar}
      archivos={archivos}
      seleccionarArchivo={seleccionarArchivo}
      continuar={validarGarantia}
      regresar={() =>
        regresarA("enRevision")
      }
      trackerProps={{
        pasoActual: 4,
        pasoMaximo,
        navegarPorTracker,
        estadoSolicitud,
        requiereGarantia,
      }}
    />
  )}

{pantalla === "obligado" &&
  requiereGarantia === true && (
    <Obligado
      datos={datos}
      actualizar={actualizar}
      continuar={validarObligado}
      regresar={() =>
        regresarA("enRevision")
      }
      trackerProps={{
        pasoActual: 4,
        pasoMaximo,
        navegarPorTracker,
        estadoSolicitud,
        requiereGarantia,
      }}
    />
  )}


{pantalla === "revision" && (
  <Revision
    datos={datos}
    guardar={guardarSolicitudSupabase}
    guardando={guardando}
    regresar={() =>
      regresarA("solicitud")
    }
    trackerProps={{
      pasoActual: 3,
      pasoMaximo,
      navegarPorTracker,
      estadoSolicitud,
      requiereGarantia,
    }}
  />
)}

{pantalla === "enRevision" && (
  <EnRevision
    datos={datos}
    folio={folio}
    trackerProps={{
      pasoActual: 3,
      pasoMaximo,
      navegarPorTracker,
      estadoSolicitud,
      requiereGarantia,
    }}
  />
)}

        {pantalla === "oferta" && (
<Oferta
  datos={datos}
  pagoOferta={pagoOferta}
  ir={ir}
  requiereGarantia={
    requiereGarantia
  }
  tipoGarantiaSolicitada={
    tipoGarantiaSolicitada
  }
  trackerProps={{
    pasoActual: 5,
    pasoMaximo,
    navegarPorTracker,
    estadoSolicitud,
    requiereGarantia,
  }}
/>
        )}

        {pantalla === "cuentaBanco" && (
          <CuentaBanco
  datos={datos}
  actualizar={actualizar}
  continuar={
    prepararContratacion
  }
  guardando={
    guardando
  }
  regresar={() =>
    regresarA("oferta")
  }
trackerProps={{
  pasoActual: 6,
  pasoMaximo,
  navegarPorTracker,
  estadoSolicitud,
  requiereGarantia,
}}
/>
        )}

      {pantalla === "contratos" && (
  <Contratos
    ir={ir}
    documentosContractuales={
      documentosContractuales
    }
    abrirDocumento={
      abrirDocumento
    }
trackerProps={{
  pasoActual: 6,
  pasoMaximo,
  navegarPorTracker,
  estadoSolicitud,
  requiereGarantia,
}}
  />
)}

{pantalla === "firma" && (
  <Firma
    regresar={() =>
      regresarA("contratos")
    }
trackerProps={{
  pasoActual: 6,
  pasoMaximo,
  navegarPorTracker,
  estadoSolicitud,
  requiereGarantia,
}}
  />
)}

        {pantalla === "tesoreriaCliente" && (
          <TesoreriaCliente
            ir={ir}
trackerProps={{
  pasoActual: 6,
  pasoMaximo,
  navegarPorTracker,
  estadoSolicitud,
  requiereGarantia,
}}
          />
        )}

        {pantalla === "dispersado" && (
          <Dispersado ir={ir} />
        )}

{pantalla === "misCreditos" && (
  <MisCreditos
    creditos={creditosContratados}
    abrirCredito={abrirCredito}
  />
)}

        {pantalla === "creditoActivo" && (
       <CreditoActivo
  datos={datos}
  creditoActivoInfo={creditoActivoInfo}
  documentosContractuales={
    documentosContractuales
  }
  abrirDocumento={
    abrirDocumento
  }
  actualizarCredito={() => cargarCreditoActivo(creditoActivoInfo?.credito?.aplicacion_id)}
/>
        )}

        {pantalla === "une" && (
          <UNE empresa={empresa} />
        )}

        {pantalla === "normatividad" && (
          <Normatividad empresa={empresa} />
        )}

        {pantalla === "buro" && <Buro />}

        {pantalla === "privacidad" && (
          <Privacidad empresa={empresa} />
        )}
        </RequisitosPortalContext.Provider>
      </main>

      <Footer empresa={empresa} ir={ir} />
    </div>
  );
}

/* =========================================================
   HEADER
========================================================= */

function Header({
  ir,
  usuario,
  perfilUsuario,
  datos,
  estadoSolicitud,
  creditosContratados,
  abrirMiSolicitud,
  iniciarNuevaSolicitud,
  cerrarSesion,
  menuMovil,
  setMenuMovil,
  legalAbierto,
  setLegalAbierto,
}) {
    const cantidadCreditos =
    creditosContratados?.length || 0;

  const tieneCreditoActivo =
    cantidadCreditos > 0 ||
    estadoSolicitud === "DISBURSED";

  const textoMenuCliente =
    cantidadCreditos > 1
      ? "Mis créditos"
      : tieneCreditoActivo
        ? "Mi crédito"
        : "Mi solicitud";

  const nombreSesion =
    datos?.tipoPersona === "moral"
      ? datos?.razonSocial
      : datos?.nombre;

const nombreMostrar =
  String(
    perfilUsuario?.nombre || ""
  )
    .trim()
    .split(/\s+/)[0] ||
  "Cliente";

  return (
    <header className="header">
      <button
        className="logoButton"
        onClick={() => ir("inicio")}
      >
        <img
          src="/logo-trisal.jpeg"
          alt="TRISAL"
          className="logo"
        />
      </button>

      <button
        className="hamburger"
        onClick={() => setMenuMovil(!menuMovil)}
      >
        {menuMovil ? "Cerrar" : "Menú"}
      </button>

      <nav
        className={
          menuMovil
            ? "desktopNav mobileNavOpen"
            : "desktopNav"
        }
      >
        <button
          className="navButton"
          onClick={() => ir("inicio")}
        >
          Inicio
        </button>

        <button
          className="navButton"
          onClick={() => ir("producto")}
        >
          Producto
        </button>

        <button
          className="navButton"
          onClick={() => ir("comoFunciona")}
        >
          Cómo funciona
        </button>

        <div className="legalDropdown">
          <button
            className="navButton"
            onClick={() => setLegalAbierto(!legalAbierto)}
          >
            Información legal
          </button>

          {legalAbierto && (
            <div className="legalMenu">
              <button onClick={() => ir("une")}>
                UNE
              </button>

              <button onClick={() => ir("normatividad")}>
                Normatividad
              </button>

              <button onClick={() => ir("buro")}>
                Buró de Entidades Financieras
              </button>

              <button onClick={() => ir("privacidad")}>
                Aviso de privacidad
              </button>
            </div>
          )}
        </div>

        {usuario ? (
          <>
          <div className="sessionUser">
  <span>Hola,</span>

  <strong>
    {nombreMostrar}
  </strong>
</div>

<button
  className="navButton"
  onClick={abrirMiSolicitud}
>
  {textoMenuCliente}
</button>

            <button
              className="logoutButton"
              onClick={cerrarSesion}
            >
              Cerrar sesión
            </button>
          </>
        ) : (
          <>
            <button
              className="navButton"
              onClick={() => ir("loginCliente")}
            >
              Iniciar sesión
            </button>

<button
  className="navCta"
  onClick={iniciarNuevaSolicitud}
>
  Solicita tu crédito
</button>
          </>
        )}
      </nav>
    </header>
  );
}

/* =========================================================
   INICIO
========================================================= */

function Inicio({
  ir,
  producto,
  usuario,
  creditosContratados,
  solicitudViva,
  abrirMiSolicitud,
  iniciarNuevaSolicitud,
}) {
  const tieneCreditoActivo =
    (creditosContratados?.length || 0) > 0;
  return (
    <section className="hero fadeUp">
      <div className="heroContent">
        <p className="eyebrow">
          CRÉDITO DIGITAL TRISAL
        </p>

        <h1>
          Financiamiento sencillo para seguir creciendo.
        </h1>

        <p className="heroText">
          Inicia tu solicitud, completa tu expediente digital
          y conoce el avance de tu crédito en todo momento.
        </p>

        <div className="buttonRow">
<button
  className="primary"
  onClick={() => {
    /*
      Ya existe una solicitud viva.
      Recuperamos esa solicitud.
    */
    if (
      usuario &&
      solicitudViva
    ) {
      abrirMiSolicitud();
      return;
    }

    /*
      Tiene crédito pero NO tiene
      una solicitud nueva en proceso.
    */
    if (
      usuario &&
      tieneCreditoActivo
    ) {
      iniciarNuevaSolicitud();
      return;
    }

    /*
      Tiene cuenta, pero todavía está
      en su primera solicitud.
    */
    if (usuario) {
      abrirMiSolicitud();
      return;
    }

    /*
      Usuario completamente nuevo.
    */
    iniciarNuevaSolicitud();
  }}
>
  {!usuario
    ? "Solicita tu crédito"
    : solicitudViva
      ? "Continuar mi solicitud"
      : tieneCreditoActivo
        ? "Realizar nueva solicitud"
        : "Continuar mi solicitud"}
</button>

          <button
            className="secondary"
            onClick={() => ir("comoFunciona")}
          >
            Ver cómo funciona
          </button>
        </div>

        <button
          className="textLinkButton"
          onClick={() => ir("producto")}
        >
          Conocer características del producto →
        </button>
      </div>

      <div className="heroCard">
        <p className="cardEyebrow">PROCESO</p>

        <h2>
          Una solicitud clara y sencilla.
        </h2>

        <MiniStep numero="1" texto="Elige monto y plazo" />
        <MiniStep numero="2" texto="Completa tu expediente" />
        <MiniStep numero="3" texto="Analizamos tu solicitud" />
        <MiniStep numero="4" texto="Recibe tu oferta" />
        <MiniStep numero="5" texto="Firma y recibe" />

        <div className="heroProductTag">
          {producto.nombre}
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   PRODUCTO
========================================================= */

function Producto({
  producto,
  ir,
  usuario,
  abrirMiSolicitud,
}) {
  const tasaMaxima =
    producto.tasaMaxima === null
      ? "Pendiente de configurar"
      : `${Number(producto.tasaMaxima).toFixed(1)}%`;

  const catPromedio =
    producto.catPromedio === null
      ? "Pendiente de cálculo"
      : `${Number(producto.catPromedio).toFixed(1)}% Sin IVA`;

  return (
    <Pagina
      titulo="Crédito Simple TRISAL"
      subtitulo="Conoce las características generales del producto antes de iniciar tu solicitud."
    >
      <section className="productHero">
        <div className="productHeroText">
          <p className="productKicker">CRÉDITO SIMPLE</p>

          <h2>
            Financiamiento para necesidades productivas y de liquidez.
          </h2>

          <p>{producto.mercadoObjetivo}</p>
        </div>

        <div className="productHeroAction">
<button
  className="goldButton"
  onClick={() => {
    if (usuario) {
      abrirMiSolicitud();
      return;
    }

    ir("registro");
  }}
>
  {usuario
    ? "Continuar mi solicitud"
    : "Iniciar solicitud"}
</button>
        </div>
      </section>

      <div className="productDataGrid">
        <ProductData
          titulo="Tipo de crédito"
          valor={producto.tipo}
        />

        <ProductData
          titulo="Tipo de tasa"
          valor={producto.tasaTipo}
        />

        <ProductData
          titulo="Monto mínimo"
          valor={moneda(producto.montoMinimo)}
        />

        <ProductData
          titulo="Monto máximo"
          valor={
            producto.montoMaximo
              ? moneda(producto.montoMaximo)
              : "Pendiente de configurar"
          }
        />

<ProductData
  titulo="Plazos"
  valor={`${producto.plazoMinimo} a ${producto.plazoMaximo} meses`}
/>

<ProductData
  titulo="Tasa anual de referencia"
  valor={`${Number(producto.tasaPromedio).toFixed(1)}%`}
/>

<ProductData
  titulo="Comisión por apertura"
  valor={`${producto.comisionAperturaMinima}% a ${producto.comisionAperturaMaxima}%`}
/>
      </div>

      <div className="catPublicCard">
        <div>
          <span className="catLabel">
            CAT PROMEDIO
          </span>

          <strong>{catPromedio}</strong>
        </div>

        <div className="catMeta">
          <span>Fecha de cálculo</span>

          <strong>
            {producto.fechaCalculoCat || "Pendiente"}
          </strong>
        </div>

        <p>{producto.metodologiaCat}</p>
      </div>

      <div className="requirementsGrid">
        <div className="card">
          <p className="cardEyebrow">PERSONA FÍSICA</p>

          <h2>Requisitos principales</h2>

          <RequirementList
            items={[
              "INE vigente.",
              "Comprobante de domicilio no mayor a 3 meses.",
              "Constancia de Situación Fiscal actualizada.",
              "Carátula bancaria.",
              "Solicitud de crédito con KYC.",
              "Autorización de consulta de Buró de Crédito.",
              "Estados de cuenta e información de ingresos.",
              "Información del cónyuge u obligado solidario cuando corresponda.",
            ]}
          />
        </div>

        <div className="card">
          <p className="cardEyebrow">PERSONA MORAL</p>

          <h2>Requisitos principales</h2>

          <RequirementList
            items={[
              "Acta constitutiva.",
              "Poderes del representante legal.",
              "Comprobante de domicilio.",
              "Carátula bancaria.",
              "Identificación y CSF del representante legal.",
              "Identificación y CSF del propietario real.",
              "Estados de cuenta.",
              "Estados financieros.",
              "Documentación de garantía u obligado solidario cuando corresponda.",
            ]}
          />
        </div>
      </div>
    </Pagina>
  );
}

/* =========================================================
   CÓMO FUNCIONA
========================================================= */

function ComoFunciona({
  ir,
  usuario,
  abrirMiSolicitud,
}) {
  const pasos = [
    {
      titulo: "Simula",
      texto:
        "Elige el monto y plazo que necesitas para iniciar tu solicitud.",
    },
    {
      titulo: "Completa tu solicitud",
      texto:
        "Proporciona tus datos, autorizaciones y la documentación necesaria para integrar tu expediente.",
    },
    {
      titulo: "Revisión",
      texto:
        "Analizamos tu solicitud y revisamos la información y documentos proporcionados.",
    },
    {
      titulo: "Garantía",
      texto:
        "Si durante el análisis se requiere una garantía u obligado solidario, te indicaremos qué información necesitamos.",
    },
    {
      titulo: "Oferta",
      texto:
        "Si tu solicitud es aprobada, podrás consultar las condiciones de la oferta de crédito.",
    },
    {
      titulo: "Firma y dispersión",
      texto:
        "Revisa tus documentos contractuales, completa el proceso de firma y recibe los recursos en tu cuenta bancaria.",
    },
  ];

  return (
    <Pagina
      titulo="Solicitar tu crédito es sencillo"
      subtitulo="Puedes conocer en todo momento la etapa en la que se encuentra tu solicitud."
    >
      <div className="simpleFlow">
        {pasos.map((paso, index) => (
          <div
            className="simpleFlowCard"
            key={paso.titulo}
          >
            <div className="stepCircle">
              {index + 1}
            </div>

            <h3>{paso.titulo}</h3>

            <p>{paso.texto}</p>
          </div>
        ))}
      </div>

      <div className="bottomAction">
        <button
          className="primary"
          onClick={() => {
            if (usuario) {
              abrirMiSolicitud();
              return;
            }

            ir("registro");
          }}
        >
          {usuario
            ? "Continuar mi solicitud"
            : "Comenzar solicitud"}
        </button>
      </div>
    </Pagina>
  );
}

/* =========================================================
   SIMULACIÓN
========================================================= */

function Simulacion({
  datos,
  actualizar,
  continuar,
  trackerProps,
  productosWeb,
  estadoCatalogo,
  recargarCatalogo,
  seleccionarProducto,
}) {
  const producto = productosWeb.find(({ version_id }) => version_id === datos.productoVersionId);
  const formatoMonto = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  const simulacionCompleta = estadoCatalogo === "listo" && !validarCondicionesProducto(producto, datos);

  return (
    <Pagina
      titulo="¿Cuánto necesitas?"
      subtitulo="Elige el producto, monto y plazo. Las condiciones financieras se determinarán después del análisis."
    >
      <Tracker {...trackerProps} />

      <div className="card formCard">
        {estadoCatalogo === "cargando" && <p role="status">Cargando productos disponibles…</p>}
        {estadoCatalogo === "error" && (
          <>
            <p role="alert">No pudimos cargar los productos.</p>
            <button type="button" className="optionButton" onClick={recargarCatalogo}>
              Volver a intentar
            </button>
          </>
        )}
        {estadoCatalogo === "listo" && productosWeb.length === 0 && (
          <p role="status">Por ahora no hay productos disponibles para solicitar en línea.</p>
        )}
        {estadoCatalogo === "listo" && productosWeb.length > 0 && (
          <label className="field">
            <span>Producto de crédito *</span>
            <select
              required
              value={producto?.version_id || ""}
              onChange={(evento) => seleccionarProducto(evento.target.value)}
            >
              <option value="">Selecciona un producto</option>
              {productosWeb.map((opcion) => (
                <option key={opcion.version_id} value={opcion.version_id}>
                  {opcion.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        {estadoCatalogo === "listo" && producto && (
          <>
            <Campo
              campo="montoSolicitado"
              label="Monto solicitado *"
              value={formatearMontoInput(datos.montoSolicitado)}
              onChange={(valor) => actualizar("montoSolicitado", limpiarMontoInput(valor))}
            />
            <p>{formatoMonto.format(producto.monto_minimo)} a {formatoMonto.format(producto.monto_maximo)} MXN</p>
            <label className="field">
              <span>Plazo solicitado (meses) *</span>
              <input
                type="number"
                required
                min={producto.plazo_minimo}
                max={producto.plazo_maximo}
                step="1"
                value={datos.plazoSolicitado}
                onChange={(evento) => actualizar("plazoSolicitado", evento.target.value)}
              />
            </label>
            <p>De {producto.plazo_minimo} a {producto.plazo_maximo} meses.</p>
            <div className="formAction">
              <button className="primary" onClick={continuar} disabled={!simulacionCompleta}>
                Continuar
              </button>
            </div>
          </>
        )}
      </div>
    </Pagina>
  );
}

/* =========================================================
   PERSONA
========================================================= */

function TipoPersona({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="¿Quién solicita el crédito?"
      subtitulo="Selecciona una opción para mostrar únicamente la información y documentos que corresponden."
    >
      <Tracker {...trackerProps} />

      <div className="choiceGrid">
        <button
          className={
            datos.tipoPersona === "fisica"
              ? "bigChoice chosen"
              : "bigChoice"
          }
          onClick={() =>
            actualizar("tipoPersona", "fisica")
          }
        >
          <span className="choiceIcon">PF</span>

          <h2>Persona Física</h2>

          <p>
            Crédito solicitado a nombre propio.
          </p>
        </button>

        <button
          className={
            datos.tipoPersona === "moral"
              ? "bigChoice chosen"
              : "bigChoice"
          }
          onClick={() =>
            actualizar("tipoPersona", "moral")
          }
        >
          <span className="choiceIcon">PM</span>

          <h2>Persona Moral</h2>

          <p>
            Crédito solicitado por una empresa o sociedad.
          </p>
        </button>
      </div>

      <NavButtons
        atras={regresar}
        continuar={continuar}
      />
    </Pagina>
  );
}

/* =========================================================
   REGISTRO / LOGIN
========================================================= */

function Registro({
  datos,
  actualizar,
  crearCuenta,
  ir,
  regresar,
}) {
  return (
    <Pagina
      titulo="Crea tu cuenta"
      subtitulo="Primero crea tu cuenta para guardar de forma segura el avance de tu solicitud."
    >
      <div className="card formCard">
        <Campo campo="celular"
          label="Celular *"
          value={datos.celular}
          onChange={(v) =>
            actualizar("celular", v)
          }
        />

        <Campo campo="correo"
          label="Correo electrónico *"
          type="email"
          value={datos.correo}
          onChange={(v) =>
            actualizar("correo", v)
          }
        />

        <Campo
          label="Contraseña *"
          type="password"
          value={datos.password}
          onChange={(v) =>
            actualizar("password", v)
          }
        />

        <NavButtons
          atras={regresar}
          continuar={crearCuenta}
          textoContinuar="Crear cuenta"
        />

        <div className="loginPrompt">
          <span>
            ¿Ya tienes cuenta?
          </span>

          <button
            className="linkButton"
            onClick={() =>
              ir("loginCliente")
            }
          >
            Iniciar sesión
          </button>
        </div>
      </div>
    </Pagina>
  );
}

function CampoPasswordRecuperacion({
  titulo,
  valor,
  cambiar,
  visible,
  alternar,
}) {
  return (
    <div style={{ marginTop: 15 }}>
      <label
        style={{
          display: "block",
          fontSize: 13,
          fontWeight: 700,
          color: "#334155",
          marginBottom: 7,
        }}
      >
        {titulo}
      </label>

      <div style={{ position: "relative" }}>
        <input
          type={visible ? "text" : "password"}
          value={valor}
          autoComplete="new-password"
          onChange={(e) => cambiar(e.target.value)}
          style={{
            width: "100%",
            minHeight: 46,
            border: "1px solid #d5deea",
            borderRadius: 9,
            padding: "10px 85px 10px 13px",
            fontSize: 15,
            boxSizing: "border-box",
            background: "#fff",
            color: "#111827",
          }}
        />

        <button
          type="button"
          onClick={alternar}
          aria-label={
            visible
              ? "Ocultar contraseña"
              : "Mostrar contraseña"
          }
          style={{
            position: "absolute",
            right: 9,
            top: "50%",
            transform: "translateY(-50%)",
            background: "transparent",
            border: 0,
            color: "#64748b",
            fontWeight: 700,
            cursor: "pointer",
            padding: 8,
          }}
        >
          {visible ? "Ocultar" : "Ver"}
        </button>
      </div>
    </div>
  );
}

function RecuperarPasswordCliente({
  volver,
  finalizarRecuperacion,
}) {
  const [correo, setCorreo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");

  const [paso, setPaso] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  const [mostrarPassword, setMostrarPassword] =
    useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] =
    useState(false);

  async function enviarCodigo() {
    if (cargando) return;

    setError("");
    setMensaje("");

    const email = correo.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Introduce un correo electrónico válido.");
      return;
    }

    setCargando(true);

    try {
      const { error: authError } =
        await supabase.auth.resetPasswordForEmail(email);

      if (authError) throw authError;

      setCorreo(email);
      setPaso(2);
      setMensaje(
        "Si el correo está registrado, recibirás un código de recuperación."
      );
    } catch (err) {
      console.error("Error solicitando recuperación:", err);
      setError(
        "No fue posible enviar la solicitud. Intenta más tarde."
      );
    } finally {
      setCargando(false);
    }
  }

  async function cambiarPassword() {
    if (cargando) return;

    setError("");
    setMensaje("");

    const codigoLimpio = String(codigo ?? "")
      .replace(/\D/g, "");

    if (!/^\d{8}$/.test(codigoLimpio)) {
      setError("Introduce un código válido de 8 dígitos.");
      return;
    }

    if (password.length < 8) {
      setError(
        "La contraseña debe tener al menos 8 caracteres."
      );
      return;
    }

    if (password !== confirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setCargando(true);

    try {
      const { error: otpError } =
        await supabase.auth.verifyOtp({
          email: correo,
          token: codigoLimpio,
          type: "recovery",
        });

if (otpError) {
  console.error("Error verificando OTP:", {
    message: otpError.message,
    status: otpError.status,
    code: otpError.code,
  });

  throw new Error(
    `No se pudo verificar el código: ${otpError.message}`
  );
}

      const { error: updateError } =
        await supabase.auth.updateUser({
          password,
        });

      if (updateError) throw updateError;

const { error: signOutError } =
  await supabase.auth.signOut();

if (signOutError) {
  console.warn("Contraseña actualizada; no se pudo cerrar sesión:", signOutError);
  setMensaje("Contraseña actualizada. Por seguridad, cierra tu sesión antes de volver a ingresar.");
}

      setPassword("");
      setConfirmacion("");
      setCodigo("");
      setPaso(3);
      if (!signOutError) finalizarRecuperacion();

      if (!signOutError) setMensaje(
        "Contraseña actualizada correctamente. Ya puedes iniciar sesión."
      );
    } catch (err) {
      console.error("Error actualizando contraseña:", err);
      setError(
        err?.message ||
        "No fue posible actualizar la contraseña."
      );
    } finally {
      setCargando(false);
    }
  }

  const estiloInput = {
    width: "100%",
    minHeight: 46,
    border: "1px solid #d5deea",
    borderRadius: 9,
    padding: "10px 13px",
    fontSize: 15,
    boxSizing: "border-box",
    background: "#fff",
    color: "#111827",
  };

  const estiloLabel = {
    display: "block",
    fontSize: 13,
    fontWeight: 700,
    color: "#334155",
    marginBottom: 7,
  };

  const estiloBoton = {
    width: "100%",
    minHeight: 46,
    border: 0,
    borderRadius: 9,
    background: "#111b2e",
    color: "#fff",
    fontWeight: 700,
    cursor: cargando ? "wait" : "pointer",
    marginTop: 12,
  };

  return (
    <div
      style={{
        minHeight: "75vh",
        padding: "35px 16px",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        background: "#f7f7f5",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 480,
          padding: "30px",
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 16,
          boxShadow: "0 12px 30px rgba(15,23,42,.06)",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            color: "#09275a",
            fontSize: 27,
            fontWeight: 800,
            letterSpacing: 2,
            marginBottom: 24,
          }}
        >
          TRISAL
        </div>

        <h2
          style={{
            fontSize: 25,
            color: "#111827",
            margin: "0 0 8px",
          }}
        >
          {paso === 3
            ? "Contraseña actualizada"
            : "Recuperar contraseña"}
        </h2>

        {paso === 1 && (
          <>
            <p style={{ color: "#64748b", lineHeight: 1.5 }}>
              Introduce tu correo y te enviaremos un
              código de verificación.
            </p>

            <div style={{ marginTop: 20 }}>
              <label style={estiloLabel}>
                Correo electrónico
              </label>

              <input
                type="email"
                autoComplete="email"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                style={estiloInput}
                onKeyDown={(e) => {
                  if (e.key === "Enter") enviarCodigo();
                }}
              />
            </div>

            <button
              type="button"
              disabled={cargando}
              onClick={enviarCodigo}
              style={estiloBoton}
            >
              {cargando ? "Enviando..." : "Enviar código"}
            </button>
          </>
        )}

        {paso === 2 && (
          <>
            <p style={{ color: "#64748b", lineHeight: 1.5 }}>
              Introduce el código recibido en tu correo
              y establece tu nueva contraseña.
            </p>

            <div style={{ marginTop: 18 }}>
              <label style={estiloLabel}>
                Código de 8 dígitos
              </label>

              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={codigo}
                onChange={(e) =>
                  setCodigo(
                    e.target.value.replace(/\D/g, "").slice(0, 8)
                  )
                }
                style={estiloInput}
              />
            </div>

<CampoPasswordRecuperacion
  titulo="Nueva contraseña"
              valor={password}
              cambiar={setPassword}
              visible={mostrarPassword}
              alternar={() =>
                setMostrarPassword((v) => !v)
              }
            />

<CampoPasswordRecuperacion
              titulo="Confirmar contraseña"
              valor={confirmacion}
              cambiar={setConfirmacion}
              visible={mostrarConfirmacion}
              alternar={() =>
                setMostrarConfirmacion((v) => !v)
              }
            />

            <button
              type="button"
              disabled={cargando}
              onClick={cambiarPassword}
              style={estiloBoton}
            >
              {cargando
                ? "Actualizando..."
                : "Cambiar contraseña"}
            </button>

            <button
              type="button"
              disabled={cargando}
              onClick={enviarCodigo}
              style={{
                display: "block",
                margin: "18px auto 0",
                border: 0,
                background: "transparent",
                color: "#a57927",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Reenviar código
            </button>
          </>
        )}

        {mensaje && (
          <div
            role="status"
            style={{
              marginTop: 18,
              padding: 12,
              background: "#ecfdf5",
              color: "#065f46",
              border: "1px solid #a7f3d0",
              borderRadius: 9,
              lineHeight: 1.5,
              fontSize: 13,
            }}
          >
            {mensaje}
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              marginTop: 18,
              padding: 12,
              background: "#fef2f2",
              color: "#b91c1c",
              borderRadius: 9,
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={volver}
          style={{
            display: "block",
            margin: "22px auto 0",
            border: 0,
            background: "transparent",
            color: "#a57927",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          ← Volver al inicio de sesión
        </button>
      </div>
    </div>
  );
}


function LoginCliente({
  ir,
  entrarPortalCliente,
  cambiarEstadoRecuperacion,
}) {
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [errorLogin, setErrorLogin] = useState("");
  const [cargando, setCargando] = useState(false);
  
const [recuperandoPassword, setRecuperandoPassword] =
  useState(
    () =>
      sessionStorage.getItem(
        "trisal_recuperando_password"
      ) === "1"
  );

  async function login() {
    setErrorLogin("");
    setCargando(true);

    const { data, error } =
      await supabase.auth.signInWithPassword({
        email: correo,
        password,
      });

    if (error) {
      setErrorLogin(
        "Correo o contraseña incorrectos, o el correo todavía no ha sido confirmado."
      );

      setCargando(false);
      return;
    }

if (data?.user) {
  await entrarPortalCliente(
    data.user.id
  );
}
    setCargando(false);
  }

if (recuperandoPassword) {
  return (
    <RecuperarPasswordCliente
      volver={() => {
        cambiarEstadoRecuperacion(false);
        setRecuperandoPassword(false);
      }}
      finalizarRecuperacion={() => {
        cambiarEstadoRecuperacion(false);
      }}
    />
  );
}

  return (
    <Pagina
      titulo="Bienvenido de nuevo"
      subtitulo="Inicia sesión para continuar con tu solicitud."
    >
      <div className="card formCard">
        <Campo
          label="Correo"
          type="email"
          value={correo}
          onChange={setCorreo}
        />

        <Campo
          label="Contraseña"
          type="password"
          value={password}
          onChange={setPassword}
        />

        {errorLogin && (
          <div className="globalError">
            {errorLogin}
          </div>
        )}

        <button
          className="primary"
          disabled={cargando}
          onClick={login}
        >
          {cargando ? "Ingresando..." : "Iniciar sesión"}
        </button>

<button
  type="button"
onClick={() => {
  cambiarEstadoRecuperacion(true);
  setRecuperandoPassword(true);
}}
  style={{
    display: "block",
    margin: "12px 0",
    padding: "6px 0",
    background: "transparent",
    border: 0,
    color: "#a57927",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  }}
>
  ¿Olvidaste tu contraseña?
</button>

<div className="loginPrompt">
  <span>¿No tienes cuenta?</span>

  <button
    className="linkButton"
    onClick={() =>
      ir("registro")
    }
  >
    Crear cuenta
  </button>
</div>
      </div>
    </Pagina>
  );
}

function ConfirmarCorreo({
  datos,
  ir,
  recuperarSolicitud,
}) {
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState("");

  async function verificar() {
    setCargando(true);
    setMensaje("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

if (session?.user) {
  const recuperada =
    await recuperarSolicitud(
      session.user.id
    );

if (!recuperada) {
  ir("simulacion");
}
  setCargando(false);
  return;
}

      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: datos.correo,
          password: datos.password,
        });

      if (error) {
        setMensaje(
          "No pudimos iniciar sesión todavía. Confirma el correo y vuelve a intentarlo."
        );

        setCargando(false);
        return;
      }

if (data?.user) {
  const recuperada =
    await recuperarSolicitud(
      data.user.id
    );

if (!recuperada) {
  ir("simulacion");
}
}
    } catch (error) {
      console.error(error);

      setMensaje(
        "No pudimos verificar tu sesión."
      );
    }

    setCargando(false);
  }

  return (
    <Pagina
      titulo="Confirma tu correo"
      subtitulo={`Enviamos un mensaje a ${
        datos.correo || "tu correo"
      }.`}
    >
      <div className="card formCard">
        <div className="notice">
          <strong>Sigue estos pasos:</strong>

          <p>1. Abre el correo de confirmación.</p>
          <p>2. Haz clic en confirmar.</p>
          <p>3. Regresa a esta página.</p>
          <p>4. Presiona el botón de abajo.</p>
        </div>

        {mensaje && (
          <div className="globalError">{mensaje}</div>
        )}

        <button
          className="primary"
          disabled={cargando}
          onClick={verificar}
        >
          {cargando
            ? "Verificando..."
            : "Ya confirmé mi correo"}
        </button>

        <button
          className="linkButton blockLink"
          onClick={() => ir("loginCliente")}
        >
          Iniciar sesión
        </button>
      </div>
    </Pagina>
  );
}

/* =========================================================
   AUTORIZACIONES
========================================================= */

function Consentimientos({
  consentimientos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Autorizaciones"
      subtitulo="Necesitamos estas autorizaciones para continuar con la evaluación."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <CheckControl
          texto={
            <>
              He leído y acepto el{" "}
              <a
                href="/aviso-privacidad-trisal-v1.pdf"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                Aviso de Privacidad
              </a>
              . *
            </>
          }
          checked={consentimientos.privacidad}
          onChange={(v) =>
            actualizar("privacidad", v)
          }
        />

        <CheckControl
          texto="Autorizo la consulta de información crediticia. *"
          checked={consentimientos.buro}
          onChange={(v) =>
            actualizar("buro", v)
          }
        />

        <CheckControl
          texto="Autorizo el tratamiento de mi información para evaluar la solicitud. *"
          checked={consentimientos.tratamiento}
          onChange={(v) =>
            actualizar("tratamiento", v)
          }
        />

        <CheckControl
          texto="Autorizo las validaciones de identidad y geolocalización que correspondan. *"
          checked={consentimientos.identidad}
          onChange={(v) =>
            actualizar("identidad", v)
          }
        />

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   DATOS SOLICITANTE
========================================================= */

function DatosSolicitante({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  if (datos.tipoPersona === "moral") {
    return (
      <Pagina
        titulo="Datos de la empresa"
        subtitulo="Completa la información de la Persona Moral, representante legal y propietario real."
      >
        <Tracker {...trackerProps} />

        <div className="card">
          <SectionDivider titulo="Empresa" />

          <div className="grid2">
            <Campo campo="razonSocial"
              label="Razón social *"
              value={datos.razonSocial}
              onChange={(v) =>
                actualizar("razonSocial", v)
              }
            />

<Campo campo="rfcEmpresa"
  label="RFC *"
  value={datos.rfcEmpresa}
  onChange={(v) =>
    actualizar("rfcEmpresa", v)
  }
/>

            <Campo campo="fechaConstitucion"
              label="Fecha de constitución *"
              type="date"
              value={datos.fechaConstitucion}
              onChange={(v) =>
                actualizar("fechaConstitucion", v)
              }
            />

            <Campo campo="actividadEconomica"
              label="Actividad económica *"
              value={datos.actividadEconomica}
              onChange={(v) =>
                actualizar("actividadEconomica", v)
              }
            />

            <Campo campo="giroMercantil"
              label="Giro / objeto social"
              value={datos.giroMercantil}
              onChange={(v) =>
                actualizar("giroMercantil", v)
              }
            />

            <Campo campo="nacionalidadEmpresa"
              label="Nacionalidad"
              value={datos.nacionalidadEmpresa}
              onChange={(v) =>
                actualizar("nacionalidadEmpresa", v)
              }
            />
          </div>

          <SectionDivider titulo="Representante legal" />

          <div className="grid2">
            <Campo campo="representanteLegal"
              label="Nombre completo *"
              value={datos.representanteLegal}
              onChange={(v) =>
                actualizar("representanteLegal", v)
              }
            />

            <Campo campo="rfcRepresentante"
              label="RFC"
              value={datos.rfcRepresentante}
              onChange={(v) =>
                actualizar("rfcRepresentante", v)
              }
            />

            <Campo campo="curpRepresentante"
              label="CURP"
              value={datos.curpRepresentante}
              onChange={(v) =>
                actualizar("curpRepresentante", v)
              }
            />
          </div>

          <SectionDivider
            titulo="Propietario real / beneficiario controlador"
          />

          <div className="grid2">
            <Campo campo="propietarioReal"
              label="Nombre *"
              value={datos.propietarioReal}
              onChange={(v) =>
                actualizar("propietarioReal", v)
              }
            />

            <Campo campo="rfcPropietarioReal"
              label="RFC"
              value={datos.rfcPropietarioReal}
              onChange={(v) =>
                actualizar("rfcPropietarioReal", v)
              }
            />
          </div>

          <NavButtons
            atras={regresar}
            continuar={continuar}
          />
        </div>
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Cuéntanos sobre ti"
      subtitulo="Completa los datos de la Persona Física solicitante."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <SectionDivider titulo="Datos personales" />

        <div className="grid2">
          <Campo campo="nombre"
            label="Nombre *"
            value={datos.nombre}
            onChange={(v) => actualizar("nombre", v)}
          />

          <Campo campo="apellidoPaterno"
            label="Apellido paterno *"
            value={datos.apellidoPaterno}
            onChange={(v) =>
              actualizar("apellidoPaterno", v)
            }
          />

          <Campo campo="apellidoMaterno"
            label="Apellido materno"
            value={datos.apellidoMaterno}
            onChange={(v) =>
              actualizar("apellidoMaterno", v)
            }
          />

<Campo campo="curp"
  label="CURP *"
  value={datos.curp}
  onChange={(v) =>
    actualizar("curp", v)
  }
/>

<Campo campo="rfc"
  label="RFC *"
  value={datos.rfc}
  onChange={(v) =>
    actualizar("rfc", v)
  }
/>

          <Campo campo="fechaNacimiento"
            label="Fecha de nacimiento *"
            type="date"
            value={datos.nacimiento}
            onChange={(v) =>
              actualizar("nacimiento", v)
            }
          />

          <Select campo="estadoCivil"
            label="Estado civil *"
            value={datos.estadoCivil}
            onChange={(v) =>
              actualizar("estadoCivil", v)
            }
            opciones={[
              "",
              "Soltero",
              "Casado",
              "Unión libre",
              "Divorciado",
              "Viudo",
            ]}
          />

          <Campo campo="dependientes"
            label="Dependientes económicos"
            type="number"
            value={datos.dependientes}
            onChange={(v) =>
              actualizar("dependientes", v)
            }
          />
        </div>

        {datos.estadoCivil === "Casado" && (
          <>
            <SectionDivider titulo="Información matrimonial" />

            <Select campo="regimenMatrimonial"
              label="Régimen matrimonial *"
              value={datos.regimenMatrimonial}
              onChange={(v) =>
                actualizar("regimenMatrimonial", v)
              }
              opciones={[
                "",
                "Separación de bienes",
                "Sociedad conyugal",
              ]}
            />
          </>
        )}

        {datos.estadoCivil === "Casado" &&
          datos.regimenMatrimonial === "Sociedad conyugal" && (
            <>
              <div className="importantNotice">
                Necesitamos información adicional del cónyuge
                por tratarse de sociedad conyugal.
              </div>

              <div className="grid2">
                <Campo campo="conyugeNombre"
                  label="Nombre del cónyuge *"
                  value={datos.conyugeNombre}
                  onChange={(v) =>
                    actualizar("conyugeNombre", v)
                  }
                />

                <Campo campo="conyugeCurp"
                  label="CURP *"
                  value={datos.conyugeCurp}
                  onChange={(v) =>
                    actualizar("conyugeCurp", v)
                  }
                />

                <Campo campo="conyugeRfc"
                  label="RFC *"
                  value={datos.conyugeRfc}
                  onChange={(v) =>
                    actualizar("conyugeRfc", v)
                  }
                />
              </div>
            </>
          )}

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   DECLARACIÓN PEP
========================================================= */

function DeclaracionPep({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  const esMoral = datos.tipoPersona === "moral";

  function seleccionarRespuesta(valor) {
    actualizar("esPep", valor);

    if (valor === "no") {
      actualizar("tipoPep", "NO_PEP");
      actualizar("detallePep", "");
    } else if (datos.tipoPep === "NO_PEP") {
      actualizar("tipoPep", "");
    }
  }

  return (
    <Pagina
      titulo="Declaración PEP"
      subtitulo={
        esMoral
          ? "Necesitamos conocer si el representante legal o propietario real se encuentra en un supuesto de Persona Políticamente Expuesta."
          : "Necesitamos conocer si te encuentras en un supuesto de Persona Políticamente Expuesta."
      }
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <div className="pepExplanation">
          <span className="pepLabel">¿QUÉ ES UNA PEP?</span>

          <h3>Persona Políticamente Expuesta</h3>

          <p>
            Es una persona que desempeña o ha desempeñado funciones públicas
            relevantes. También pueden existir supuestos relacionados con
            familiares cercanos o personas con determinados vínculos
            patrimoniales con una PEP.
          </p>

        </div>

        <SectionDivider
          titulo={
            esMoral
              ? "¿El representante legal o propietario real es o puede ser PEP? *"
              : "¿Eres o has sido una Persona Políticamente Expuesta? *"
          }
        />

        <div className="choiceGrid pepChoiceGrid">
          <button
            type="button"
            className={
              datos.esPep === "no"
                ? "bigChoice chosen pepChoice"
                : "bigChoice pepChoice"
            }
            onClick={() => seleccionarRespuesta("no")}
          >
            <span className="choiceIcon">NO</span>
            <h2>No, no soy PEP</h2>
            <p>No me encuentro en los supuestos descritos.</p>
          </button>

          <button
            type="button"
            className={
              datos.esPep === "si"
                ? "bigChoice chosen pepChoice"
                : "bigChoice pepChoice"
            }
            onClick={() => seleccionarRespuesta("si")}
          >
            <span className="choiceIcon">SÍ</span>
            <h2>Sí, soy o puedo ser PEP</h2>
            <p>Quiero proporcionar información adicional.</p>
          </button>
        </div>

        {datos.esPep === "si" && (
          <div className="pepDetails">
            <Select campo="tipoPep"
              label="Supuesto PEP *"
              value={datos.tipoPep}
              onChange={(v) => actualizar("tipoPep", v)}
              opciones={[
                "",
                "PEP_DIRECTO",
                "FAMILIAR_PEP",
                "VINCULO_PATRIMONIAL_PEP",
              ]}
            />

            <label className="field">
              <span>Describe el cargo, relación o vínculo * </span>
              <textarea
                value={datos.detallePep}
                onChange={(e) => actualizar("detallePep", e.target.value)}
                placeholder="Ej. cargo público, institución, parentesco o vínculo relevante."
              />
            </label>

            <div className="importantNotice">
              Declarar que eres o puedes ser PEP no significa que tu crédito sea
              rechazado automáticamente. La información será revisada como parte
              del proceso de conocimiento del cliente.
            </div>
          </div>
        )}

        <CheckControl
          texto="Declaro que la información proporcionada en esta declaración es verdadera y completa. *"
          checked={Boolean(datos.declaracionPepAceptada)}
          onChange={(v) => actualizar("declaracionPepAceptada", v)}
        />

        <NavButtons atras={regresar} continuar={continuar} />
      </div>
    </Pagina>
  );
}

/* =========================================================
   DOCUMENTOS
========================================================= */

function DocumentosIdentidad({
  datos,
  archivos,
  seleccionarArchivo,
  continuar,
  regresar,
  trackerProps,
}) {
  const fisica = datos.tipoPersona === "fisica";

  return (
    <Pagina
      titulo={
        fisica
          ? "Tus documentos"
          : "Documentos de la empresa"
      }
      subtitulo="Carga la documentación necesaria para integrar el expediente."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        {fisica ? (
          <>
            <Upload campo="pfIneFrente"
              titulo="INE vigente — frente *"
              archivo={archivos.pfIneFrente}
              onChange={(f) =>
                seleccionarArchivo("pfIneFrente", f)
              }
            />

            <Upload campo="pfIneReverso"
              titulo="INE vigente — reverso *"
              archivo={archivos.pfIneReverso}
              onChange={(f) =>
                seleccionarArchivo("pfIneReverso", f)
              }
            />

            <Upload campo="pfComprobanteDomicilio"
              titulo="Comprobante de domicilio no mayor a 3 meses *"
              archivo={archivos.pfComprobanteDomicilio}
              onChange={(f) =>
                seleccionarArchivo(
                  "pfComprobanteDomicilio",
                  f
                )
              }
            />

            <Upload campo="pfCsf"
              titulo="Constancia de Situación Fiscal actualizada *"
              archivo={archivos.pfCsf}
              onChange={(f) =>
                seleccionarArchivo("pfCsf", f)
              }
            />

            <Upload campo="pfCaratulaBancaria"
              titulo="Carátula bancaria *"
              archivo={archivos.pfCaratulaBancaria}
              onChange={(f) =>
                seleccionarArchivo(
                  "pfCaratulaBancaria",
                  f
                )
              }
            />

            <Upload campo="pfSolicitudKyc"
              titulo="Solicitud de crédito / KYC *"
              archivo={archivos.pfSolicitudKyc}
              onChange={(f) =>
                seleccionarArchivo("pfSolicitudKyc", f)
              }
            />

            <Upload campo="pfAutorizacionBuro"
              titulo="Autorización de consulta de Buró *"
              archivo={archivos.pfAutorizacionBuro}
              onChange={(f) =>
                seleccionarArchivo(
                  "pfAutorizacionBuro",
                  f
                )
              }
            />

            {datos.estadoCivil === "Casado" &&
              datos.regimenMatrimonial ===
                "Sociedad conyugal" && (
                <>
                  <SectionDivider titulo="Cónyuge" />

                  <Upload campo="conyugeIne"
                    titulo="INE del cónyuge *"
                    archivo={archivos.conyugeIne}
                    onChange={(f) =>
                      seleccionarArchivo("conyugeIne", f)
                    }
                  />

                  <Upload campo="conyugeCsf"
                    titulo="CSF del cónyuge *"
                    archivo={archivos.conyugeCsf}
                    onChange={(f) =>
                      seleccionarArchivo("conyugeCsf", f)
                    }
                  />
                </>
              )}
          </>
        ) : (
          <>
            <Upload campo="pmActaConstitutiva"
              titulo="Acta constitutiva *"
              archivo={archivos.pmActaConstitutiva}
              onChange={(f) =>
                seleccionarArchivo("pmActaConstitutiva", f)
              }
            />

            <Upload campo="pmPoderes"
              titulo="Poderes del representante legal *"
              archivo={archivos.pmPoderes}
              onChange={(f) =>
                seleccionarArchivo("pmPoderes", f)
              }
            />

            <Upload campo="pmComprobanteDomicilio"
              titulo="Comprobante de domicilio *"
              archivo={archivos.pmComprobanteDomicilio}
              onChange={(f) =>
                seleccionarArchivo(
                  "pmComprobanteDomicilio",
                  f
                )
              }
            />

            <Upload campo="pmCaratulaBancaria"
              titulo="Carátula bancaria *"
              archivo={archivos.pmCaratulaBancaria}
              onChange={(f) =>
                seleccionarArchivo(
                  "pmCaratulaBancaria",
                  f
                )
              }
            />

            <Upload campo="pmIdRepresentante"
              titulo="Identificación representante legal *"
              archivo={archivos.pmIdRepresentante}
              onChange={(f) =>
                seleccionarArchivo("pmIdRepresentante", f)
              }
            />

            <Upload campo="pmCsfRepresentante"
              titulo="CSF representante legal *"
              archivo={archivos.pmCsfRepresentante}
              onChange={(f) =>
                seleccionarArchivo("pmCsfRepresentante", f)
              }
            />

            <Upload campo="pmIdPropietario"
              titulo="Identificación propietario real *"
              archivo={archivos.pmIdPropietario}
              onChange={(f) =>
                seleccionarArchivo("pmIdPropietario", f)
              }
            />

            <Upload campo="pmCsfPropietario"
              titulo="CSF propietario real *"
              archivo={archivos.pmCsfPropietario}
              onChange={(f) =>
                seleccionarArchivo("pmCsfPropietario", f)
              }
            />
          </>
        )}

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   DOMICILIO
========================================================= */

function Domicilio({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Domicilio"
      subtitulo={
        datos.tipoPersona === "moral"
          ? "Ingresa el domicilio fiscal u operativo de la empresa."
          : "Ingresa el domicilio actual del solicitante."
      }
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <div className="grid2">
          <Campo campo="calle"
            label="Calle *"
            value={datos.calle}
            onChange={(v) => actualizar("calle", v)}
          />

          <Campo campo="numeroExterior"
            label="Número exterior *"
            value={datos.numeroExterior}
            onChange={(v) =>
              actualizar("numeroExterior", v)
            }
          />

          <Campo campo="colonia"
            label="Colonia *"
            value={datos.colonia}
            onChange={(v) => actualizar("colonia", v)}
          />

          <Campo campo="codigoPostal"
            label="Código postal *"
            value={datos.cp}
            onChange={(v) => actualizar("cp", v)}
          />

          <Campo campo="municipio"
            label="Municipio *"
            value={datos.municipio}
            onChange={(v) => actualizar("municipio", v)}
          />

<Select campo="estado"
  label="Estado *"
  value={datos.estado}
  onChange={(v) =>
    actualizar("estado", v)
  }
  opciones={[
    "",
    "Aguascalientes",
    "Baja California",
    "Baja California Sur",
    "Campeche",
    "Chiapas",
    "Chihuahua",
    "Ciudad de México",
    "Coahuila",
    "Colima",
    "Durango",
    "Estado de México",
    "Guanajuato",
    "Guerrero",
    "Hidalgo",
    "Jalisco",
    "Michoacán",
    "Morelos",
    "Nayarit",
    "Nuevo León",
    "Oaxaca",
    "Puebla",
    "Querétaro",
    "Quintana Roo",
    "San Luis Potosí",
    "Sinaloa",
    "Sonora",
    "Tabasco",
    "Tamaulipas",
    "Tlaxcala",
    "Veracruz",
    "Yucatán",
    "Zacatecas",
  ]}
/>
        </div>

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   INGRESOS
========================================================= */

function Ingresos({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  const fisica = datos.tipoPersona === "fisica";

  return (
    <Pagina
      titulo={
        fisica
          ? "Trabajo e ingresos"
          : "Información financiera"
      }
      subtitulo="Esta información nos ayuda a evaluar la capacidad de pago."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        {fisica ? (
          <div className="grid2">
            <Select campo="ocupacion"
              label="Actividad *"
              value={datos.ocupacion}
              onChange={(v) =>
                actualizar("ocupacion", v)
              }
              opciones={[
                "",
                "Empleado",
                "Independiente",
                "Negocio propio",
              ]}
            />

            <Campo campo="empresaActividad"
              label="Empresa o actividad *"
              value={datos.empresaActividad}
              onChange={(v) =>
                actualizar("empresaActividad", v)
              }
            />

<Select campo="antiguedad"
  label="Antigüedad *"
  value={datos.antiguedad}
  onChange={(v) =>
    actualizar("antiguedad", v)
  }
  opciones={[
    "",
    "Menos de 1 año",
    "1 año",
    "2 años",
    "3 años",
    "4 años",
    "5 años o más",
  ]}
/>

<Campo campo="ingreso"
  label="Ingreso mensual *"
  value={formatearMontoInput(
    datos.ingreso
  )}
  onChange={(v) =>
    actualizar(
      "ingreso",
      limpiarMontoInput(v)
    )
  }
/>
          </div>
        ) : (
          <div className="grid2">
<Campo campo="ventasMensuales"
  label="Ventas mensuales aproximadas *"
  value={formatearMontoInput(
    datos.ventasMensuales
  )}
  onChange={(v) =>
    actualizar(
      "ventasMensuales",
      limpiarMontoInput(v)
    )
  }
/>

<Select campo="antiguedad"
  label="Antigüedad de la empresa"
  value={datos.antiguedad}
  onChange={(v) =>
    actualizar("antiguedad", v)
  }
  opciones={[
    "",
    "Menos de 1 año",
    "1 año",
    "2 años",
    "3 años",
    "4 años",
    "5 años o más",
  ]}
/>
          </div>
        )}

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   FINANCIEROS
========================================================= */

function DocumentosFinancieros({
  datos,
  archivos,
  seleccionarArchivo,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Información financiera"
      subtitulo="Carga la documentación financiera disponible."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <Upload campo="estadosCuenta"
          titulo="Estados de cuenta — últimos meses *"
          archivo={archivos.estadosCuenta}
          onChange={(f) =>
            seleccionarArchivo("estadosCuenta", f)
          }
        />

        {datos.tipoPersona === "fisica" && (
          <>
            <Upload campo="comprobanteIngresos"
              titulo="Recibos de nómina / comprobantes de ingresos"
              archivo={archivos.comprobanteIngresos}
              onChange={(f) =>
                seleccionarArchivo(
                  "comprobanteIngresos",
                  f
                )
              }
            />

            <Upload campo="declaraciones"
              titulo="Declaraciones fiscales"
              archivo={archivos.declaraciones}
              onChange={(f) =>
                seleccionarArchivo("declaraciones", f)
              }
            />
          </>
        )}

        {datos.tipoPersona === "moral" && (
          <Upload campo="estadosFinancieros"
            titulo="Estados financieros *"
            archivo={archivos.estadosFinancieros}
            onChange={(f) =>
              seleccionarArchivo("estadosFinancieros", f)
            }
          />
        )}

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   SOLICITUD
========================================================= */

function Solicitud({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Confirma lo que necesitas"
      subtitulo="Estas son las condiciones solicitadas. Todavía no representan una oferta de crédito."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <div className="grid2">
<Campo campo="montoSolicitado"
  label="Monto solicitado *"
  value={formatearMontoInput(
    datos.montoSolicitado
  )}
  onChange={(v) =>
    actualizar(
      "montoSolicitado",
      limpiarMontoInput(v)
    )
  }
/>

          <Select campo="plazoSolicitado"
            label="Plazo solicitado *"
            value={datos.plazoSolicitado}
            onChange={(v) =>
              actualizar("plazoSolicitado", v)
            }
            opciones={["3", "6", "9", "12"]}
          />

          <Select campo="destino"
            label="Destino del crédito *"
            value={datos.destino}
            onChange={(v) =>
              actualizar("destino", v)
            }
            opciones={[
              "",
              "Capital de trabajo",
              "Inventario",
              "Equipo o maquinaria",
              "Liquidez",
              "Proyecto productivo",
              "Otro",
            ]}
          />
        </div>

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   GARANTÍA
========================================================= */

function TipoCredito({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Estructura de la operación"
      subtitulo="Para esta demostración puedes visualizar las dos posibles rutas."
    >
      <Tracker {...trackerProps} />

      <div className="choiceGrid">
        <button
          className={
            datos.tipoCredito === "sin"
              ? "bigChoice chosen"
              : "bigChoice"
          }
          onClick={() =>
            actualizar("tipoCredito", "sin")
          }
        >
          <span className="choiceIcon">SG</span>

          <h2>Sin garantía</h2>

          <p>
            La evaluación se concentra principalmente en
            el perfil y capacidad de pago.
          </p>
        </button>

        <button
          className={
            datos.tipoCredito === "con"
              ? "bigChoice chosen"
              : "bigChoice"
          }
          onClick={() =>
            actualizar("tipoCredito", "con")
          }
        >
          <span className="choiceIcon">CG</span>

          <h2>Con garantía</h2>

          <p>
            La operación incorpora una garantía adicional
            como respaldo.
          </p>
        </button>
      </div>

      <NavButtons
        atras={regresar}
        continuar={continuar}
      />
    </Pagina>
  );
}

function Garantia({
  datos,
  actualizar,
  archivos,
  seleccionarArchivo,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Garantía"
      subtitulo="Indica cómo se respaldará la operación."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <Select campo="tipoGarantia"
          label="Tipo de garantía *"
          value={datos.tipoGarantia}
          onChange={(v) =>
            actualizar("tipoGarantia", v)
          }
          opciones={[
            "",
            "Obligado solidario",
            "Vehículo",
            "Equipo o maquinaria",
            "Inmueble",
            "Otra",
          ]}
        />

        {datos.tipoGarantia &&
          datos.tipoGarantia !== "Obligado solidario" && (
            <>
              <Campo campo="descripcionGarantia"
                label="Descripción *"
                value={datos.descripcionGarantia}
                onChange={(v) =>
                  actualizar("descripcionGarantia", v)
                }
              />

              <Campo campo="valorGarantia"
                label="Valor estimado *"
                type="number"
                value={datos.valorGarantia}
                onChange={(v) =>
                  actualizar("valorGarantia", v)
                }
              />

              <Upload campo="garantiaDocumentacion"
                titulo="Documentación de la garantía *"
                archivo={archivos.garantiaDocumentacion}
                onChange={(f) =>
                  seleccionarArchivo(
                    "garantiaDocumentacion",
                    f
                  )
                }
              />
            </>
          )}

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

function Obligado({
  datos,
  actualizar,
  continuar,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Obligado solidario"
      subtitulo="El obligado solidario tendrá posteriormente un expediente independiente."
    >
      <Tracker {...trackerProps} />

      <div className="card formCard">
        <Campo campo="garanteNombre"
          label="Nombre completo *"
          value={datos.garanteNombre}
          onChange={(v) =>
            actualizar("garanteNombre", v)
          }
        />

        <Campo campo="garanteRfc"
          label="RFC *"
          value={datos.garanteRfc}
          onChange={(v) =>
            actualizar("garanteRfc", v)
          }
        />

        <Campo campo="garanteTelefono"
          label="Celular *"
          value={datos.garanteTelefono}
          onChange={(v) =>
            actualizar("garanteTelefono", v)
          }
        />

        <Campo campo="garanteCorreo"
          label="Correo *"
          type="email"
          value={datos.garanteCorreo}
          onChange={(v) =>
            actualizar("garanteCorreo", v)
          }
        />

        <NavButtons
          atras={regresar}
          continuar={continuar}
        />
      </div>
    </Pagina>
  );
}

/* =========================================================
   REVISIÓN
========================================================= */

function Revision({
  datos,
  guardar,
  guardando,
  regresar,
  trackerProps,
}) {
const nombre =
  datos.tipoPersona === "moral"
    ? String(datos.razonSocial || "")
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase()
    : [
        datos.nombre,
        datos.apellidoPaterno,
        datos.apellidoMaterno,
      ]
        .filter(Boolean)
        .join(" ")
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase();

  return (
    <Pagina
      titulo="Revisa tu solicitud"
      subtitulo="Confirma que la información sea correcta antes de enviarla."
    >
      <Tracker {...trackerProps} />

      <div className="card reviewCard">
        <div className="summaryGrid">
          <SummaryCard
            titulo="Solicitante"
            valor={nombre}
          />

          <SummaryCard
            titulo="Tipo"
            valor={
              datos.tipoPersona === "moral"
                ? "Persona Moral"
                : "Persona Física"
            }
          />

          <SummaryCard
            titulo="Monto"
            valor={moneda(datos.montoSolicitado)}
          />

          <SummaryCard
            titulo="Plazo"
            valor={`${datos.plazoSolicitado} meses`}
          />

          <SummaryCard
            titulo="Destino"
            valor={datos.destino}
          />

        </div>

        <NavButtons
          atras={regresar}
          continuar={guardar}
          textoContinuar={
            guardando
              ? "Enviando..."
              : "Enviar solicitud"
          }
          disabled={guardando}
        />
      </div>
    </Pagina>
  );
}

function EnRevision({
  datos,
  folio,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Solicitud recibida"
      subtitulo={`Folio ${folio || "TRI-XXXXXX"}`}
    >
      <Tracker {...trackerProps} />

      <div className="statusCard">
        <div className="statusIcon">03</div>

        <div>
          <p className="cardEyebrow">
            EN REVISIÓN
          </p>

          <h2>
            Estamos analizando tu solicitud.
          </h2>

          <p>
            Un ejecutivo revisará tu expediente completo.
            Cuando exista una resolución, esta pantalla se
            actualizará automáticamente.
          </p>
        </div>
      </div>

      <div className="summaryGrid">
        <SummaryCard
          titulo="Monto solicitado"
          valor={moneda(datos.montoSolicitado)}
        />

        <SummaryCard
          titulo="Plazo solicitado"
          valor={`${datos.plazoSolicitado} meses`}
        />
      </div>

      <div className="notice">
        No necesitas realizar ninguna acción por ahora.
        Mantén esta página abierta o vuelve a iniciar sesión
        posteriormente para consultar el resultado.
      </div>
    </Pagina>
  );
}


/* =========================================================
   OFERTA
========================================================= */

function Oferta({
  datos,
  pagoOferta,
  ir,
  trackerProps,
  requiereGarantia,
  tipoGarantiaSolicitada,
}) {
  return (
    <Pagina
      titulo="Tenemos una oferta para ti"
      subtitulo="Aquí aparecen por primera vez las condiciones financieras de tu oferta individual."
    >
      <Tracker {...trackerProps} />

      <div className="offerHero">
        <p className="offerEyebrow">
          MONTO APROBADO
        </p>

        <h2>{moneda(datos.montoAprobado)}</h2>
      </div>

      <div className="offerGrid">
        <OfertaDato
          titulo="Plazo"
          valor={`${datos.plazoAprobado} meses`}
        />

        <OfertaDato
          titulo="Tasa anual fija"
          valor={`${Number(datos.tasaAprobada).toFixed(1)}%`}
        />

        <OfertaDato
          titulo="Tasa moratoria anual"
          valor={`${Number(datos.tasaMoratoriaAprobada || 0).toFixed(1)}%`}
        />

        <OfertaDato
          titulo="Pago estimado"
          valor={moneda(pagoOferta)}
        />

        <OfertaDato
          titulo="Comisión por apertura"
          valor={`${Number(datos.comisionAprobada).toFixed(1)}%`}
        />

<OfertaDato
  titulo="CAT"
  valor={
    datos.catAprobado !== ""
      ? `${Number(datos.catAprobado).toFixed(1)}%`
      : "Pendiente"
  }
/>

<OfertaDato
  titulo="Garantía"
  valor={
    requiereGarantia === true
      ? tipoGarantiaSolicitada ||
        datos.tipoGarantia ||
        "Requerida"
      : "No requerida"
  }
/>
      </div>

      <div className="buttonRow">
        <button
          className="primary"
          onClick={() => ir("cuentaBanco")}
        >
          Aceptar oferta
        </button>

        <button className="secondary">
          Rechazar oferta
        </button>
      </div>
    </Pagina>
  );
}

/* =========================================================
   FIRMA
========================================================= */
function CuentaBanco({
  datos,
  actualizar,
  continuar,
  guardando,
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Cuenta bancaria"
      subtitulo="Confirma la cuenta donde deseas recibir el crédito."
    >
      <Tracker {...trackerProps} />

      <div className="card formCard">
        <Campo campo="banco"
          label="Banco *"
          value={datos.banco}
          onChange={(v) =>
            actualizar("banco", v)
          }
        />

        <Campo campo="clabe"
          label="CLABE interbancaria *"
          value={datos.clabe}
          onChange={(v) =>
            actualizar(
              "clabe",
              v.replace(/\D/g, "").slice(0, 18)
            )
          }
        />

        <NavButtons
          atras={regresar}
          continuar={continuar}
          textoContinuar={
            guardando
              ? "Preparando documentos..."
              : "Continuar a documentos"
          }
          disabled={guardando}
        />
      </div>
    </Pagina>
  );
}


function Contratos({
  ir,
  trackerProps,
  documentosContractuales,
  abrirDocumento,
}) {
  const tipoContrato =
    documentosContractuales?.CONTRATO_PF
      ? "CONTRATO_PF"
      : documentosContractuales?.CONTRATO_PM
      ? "CONTRATO_PM"
      : documentosContractuales?.CONTRATO
      ? "CONTRATO"
      : null;

  const contratoDisponible =
    Boolean(tipoContrato);

  const tablaDisponible =
    Boolean(
      documentosContractuales?.TABLA_AMORTIZACION
    );

  const pagareDisponible =
    Boolean(
      documentosContractuales?.PAGARE
    );

  const domiciliacionDisponible =
    Boolean(
      documentosContractuales?.DOMICILIACION
    );

  /*
    Por ahora no hacemos obligatorio el pagaré para continuar,
    porque todavía estamos confirmando su plantilla/generación.
  */
  const documentosListos =
    contratoDisponible &&
    tablaDisponible &&
    domiciliacionDisponible;

  return (
    <Pagina
      titulo="Documentos contractuales"
      subtitulo="Revisa tus documentos contractuales antes de continuar."
    >
      <Tracker {...trackerProps} />

      <div className="card">
        <Documento
          titulo="Contrato de crédito"
          disponible={contratoDisponible}
          onVer={() => {
            if (tipoContrato) {
              abrirDocumento(tipoContrato);
            }
          }}
        />

        <Documento
          titulo="Tabla de amortización"
          disponible={tablaDisponible}
          onVer={() => {
            if (tablaDisponible) {
              abrirDocumento(
                "TABLA_AMORTIZACION"
              );
            }
          }}
        />

        <Documento
          titulo="Pagaré"
          disponible={pagareDisponible}
          onVer={() => {
            if (pagareDisponible) {
              abrirDocumento("PAGARE");
            }
          }}
        />

        <Documento
          titulo="Autorización de domiciliación"
          disponible={domiciliacionDisponible}
          onVer={() => {
            if (domiciliacionDisponible) {
              abrirDocumento(
                "DOMICILIACION"
              );
            }
          }}
        />

<div
  className="navigation"
  style={{ justifyContent: "flex-end" }}
>
  <button
    type="button"
    className="primary"
    onClick={() => ir("firma")}
    disabled={!documentosListos}
  >
    Continuar
  </button>
</div>
      </div>
    </Pagina>
  );
}


function Firma({
  regresar,
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Firma de documentos"
      subtitulo="Tus documentos están listos para formalización."
    >
      <Tracker {...trackerProps} />

      <div className="statusCard">
        <div className="statusIcon">✍</div>

        <div>
          <p className="cardEyebrow">
            FIRMA PENDIENTE
          </p>

          <h2>
            Tus documentos están pendientes de firma.
          </h2>

          <p>
            Un ejecutivo de TRISAL coordinará contigo la firma
            física o el proceso de firma correspondiente.
          </p>

          <p>
            Cuando la documentación haya sido confirmada,
            el estado de tu crédito se actualizará
            automáticamente.
          </p>
        </div>
      </div>

      <div className="buttonRow">
        <button
          type="button"
          className="secondary"
          onClick={regresar}
        >
          ← Regresar a documentos
        </button>
      </div>
    </Pagina>
  );
}

function TesoreriaCliente({
  trackerProps,
}) {
  return (
    <Pagina
      titulo="Todo listo"
      subtitulo="Tu crédito se encuentra en proceso de dispersión."
    >
      <Tracker {...trackerProps} />

      <div className="statusCard">
        <div className="successIcon">✓</div>

        <div>
          <p className="cardEyebrow">
            LISTO PARA DISPERSIÓN
          </p>

          <h2>
            La documentación de tu crédito está completa.
          </h2>

          <p>
            TRISAL realizará las validaciones operativas finales
            y la dispersión de los recursos a la cuenta bancaria
            registrada.
          </p>

          <p>
            Cuando la dispersión sea confirmada, el estado de tu
            crédito se actualizará automáticamente.
          </p>
        </div>
      </div>
    </Pagina>
  );
}

function Dispersado({ ir }) {
  return (
    <Pagina
      titulo="¡Tu crédito fue depositado!"
      subtitulo="La operación ahora se encuentra activa."
    >
      <div className="statusCard">
        <div className="successIcon">✓</div>

        <div>
          <p className="cardEyebrow">
            CRÉDITO ACTIVO
          </p>

          <h2>
            Los recursos fueron dispersados.
          </h2>

          <button
            className="primary"
            onClick={() => ir("creditoActivo")}
          >
            Ver mi crédito
          </button>
        </div>
      </div>
    </Pagina>
  );
}

function MisCreditos({
  creditos,
  abrirCredito,
}) {
  function fechaCredito(fecha) {
    if (!fecha) {
      return "Sin pago pendiente";
    }

    return new Date(
      `${String(fecha).slice(0, 10)}T12:00:00`
    ).toLocaleDateString(
      "es-MX",
      {
        day: "numeric",
        month: "long",
        year: "numeric",
      }
    );
  }

  return (
    <Pagina
      titulo="Mis créditos"
      subtitulo="Consulta tus créditos contratados, saldos y próximos pagos."
    >
      <div className="myCreditsGrid">
        {creditos.map((credito) => (
          <button
            type="button"
            className="myCreditCard"
            key={credito.id}
            onClick={() =>
              abrirCredito(credito)
            }
          >
            <div className="myCreditCardHeader">
              <div>
                <span className="myCreditEyebrow">
                  TRISAL · CRÉDITO SIMPLE
                </span>

                <h2>
                  {credito.folio_credito ||
                    "Crédito"}
                </h2>
              </div>

              <span className="myCreditBadge">
                Crédito activo
              </span>
            </div>

            <div className="myCreditCardData">
              <div>
                <span>Saldo actual</span>

                <strong>
                  {moneda(
                    credito.saldo_capital
                  )}
                </strong>
              </div>

              <div>
                <span>Próximo pago</span>

              <strong>
  {credito.proximoPago
    ? moneda(
        credito.montoProximoPago
      )
    : "Sin pago pendiente"}
</strong>
              </div>

              <div>
                <span>Fecha</span>

            <strong>
  {credito.proximoPago
    ? fechaCredito(
        credito.proximoPago
          .fecha_vencimiento
      )
    : "Sin pago pendiente"}
</strong>
              </div>
            </div>

            <div className="myCreditCardFooter">
              <span>
                Monto original{" "}
                <strong>
                  {moneda(
                    credito.monto_original
                  )}
                </strong>
              </span>

              <strong>
                Ver crédito →
              </strong>
            </div>
          </button>
        ))}
      </div>
    </Pagina>
  );
}

function CreditoActivo({
  datos,
  creditoActivoInfo,
  documentosContractuales,
  abrirDocumento,
  actualizarCredito,
}) {

const [seccion, setSeccion] = useState("resumen");

const [pestanaFinanciera, setPestanaFinanciera] =
  useState("estado_cuenta");

    const credito =
  creditoActivoInfo?.credito ||
  null;

const calendario =
  creditoActivoInfo?.calendario ||
  [];

  const contratoTipo =
    documentosContractuales?.CONTRATO_PF
      ? "CONTRATO_PF"
      : documentosContractuales?.CONTRATO_PM
      ? "CONTRATO_PM"
      : documentosContractuales?.CONTRATO
      ? "CONTRATO"
      : null;

  const contratoDisponible =
    Boolean(contratoTipo);

  const tablaDisponible =
    Boolean(
      documentosContractuales
        ?.TABLA_AMORTIZACION
    );

  const pagareDisponible =
    Boolean(
      documentosContractuales
        ?.PAGARE
    );

  const domiciliacionDisponible =
    Boolean(
      documentosContractuales
        ?.DOMICILIACION
    );

  const proximoPago =
    creditoActivoInfo?.proximoPago ||
    null;

    const montoProximoPago =
  proximoPago
    ? Math.max(
        0,
        Number(
          proximoPago.pago_total ||
            0
        ) -
          Number(
            proximoPago.monto_pagado ||
              0
          )
      )
    : 0;

  const pagos =
    creditoActivoInfo?.pagos ||
    [];

    function estadoPagoCliente(estado, cuota) {
  const valor = String(
    estado || ""
  ).toUpperCase();

  const total =
    Number(cuota?.pago_total || 0);

  const pagado =
    Number(cuota?.monto_pagado || 0);

  const vencimiento =
    cuota?.fecha_vencimiento
      ? new Date(
          `${cuota.fecha_vencimiento}T23:59:59`
        )
      : null;

  if (
    total > 0 &&
    pagado >= total
  ) {
    return "Pagado";
  }

  if (pagado > 0) {
    return "Pendiente de pagar";
  }

  if (
    vencimiento &&
    vencimiento < new Date()
  ) {
    return "Vencido";
  }

  if (
    valor === "PAID" ||
    valor === "PAGADO"
  ) {
    return "Pagado";
  }

  return "Pendiente";
}

  function fechaMX(fecha) {
    if (!fecha) {
      return "-";
    }

    return new Date(
      `${String(fecha).slice(0, 10)}T12:00:00`
    ).toLocaleDateString(
      "es-MX",
      {
        day: "2-digit",
        month: "long",
        year: "numeric",
      }
    );
  }

  return (

<div className="creditCompactPage">
  <Pagina
    titulo="Mi crédito"
    subtitulo="Saldo, movimientos y documentos de tu financiamiento."
  >


<div className="creditIdentityCard creditIdentityCompact">
  <div className="creditIdentityTop">
    <div>
      <span className="creditIdentityEyebrow">
        TRISAL · CRÉDITO SIMPLE
      </span>

      <h2>
        {credito?.folio_credito || "Crédito activo"}
      </h2>
    </div>

    <span className="creditStatusBadge">
      Crédito activo
    </span>
  </div>

  <div className="creditExecutiveGrid">
    <div className="creditExecutiveMain">
      <span>Capital pendiente</span>
      <strong>{moneda(credito?.saldo_capital)}</strong>
    </div>

    <div className="creditExecutiveMain">
      <span>Próximo pago</span>
      <strong>
        {proximoPago
          ? moneda(montoProximoPago)
          : "Sin pago pendiente"}
      </strong>
    </div>

    <div>
      <span>Próximo vencimiento</span>
      <strong>
        {proximoPago
          ? fechaMX(proximoPago.fecha_vencimiento)
          : "Sin vencimientos"}
      </strong>
    </div>

    <div>
      <span>Monto original</span>
      <strong>{moneda(credito?.monto_original)}</strong>
    </div>

    <div>
      <span>Plazo contratado</span>
      <strong>{credito?.plazo_meses || "-"} meses</strong>
    </div>
  </div>

  <div className="creditExecutiveFooter">
    <span>
      FDG5 SERVICIOS · SOFOM E.N.R.
    </span>

    <div className="creditExecutiveActions">
      <button
        type="button"
        onClick={() => {
          setPestanaFinanciera("estado_cuenta");
          document
            .getElementById("detalle-financiero")
            ?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
        }}
      >
        Ver movimientos ↓
      </button>

      <button
        type="button"
        onClick={() => {
          setPestanaFinanciera("calendario");
          document
            .getElementById("detalle-financiero")
            ?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
        }}
      >
        Ver calendario ↓
      </button>
    </div>
  </div>
</div>


<PagoMercadoPago credito={credito} proximoPago={proximoPago} actualizarCredito={actualizarCredito} />

<div className="creditDocumentsBar">
  <button
    type="button"
    className="creditDocumentsButton"
    onClick={() =>
      setSeccion((actual) =>
        actual === "documentos"
          ? null
          : "documentos"
      )
    }
  >
    <span>
      Documentos del crédito
    </span>

    <span>
      {seccion === "documentos"
        ? "Ocultar ↑"
        : "Consultar ↓"}
    </span>
  </button>
</div>

{seccion === "documentos" && (
  <div className="portalDetail">
    <div className="sectionTitle">
      Documentos de tu crédito
    </div>

    <div className="creditDocumentList">
      <button
        type="button"
        onClick={() =>
          abrirDocumento(
            "CONTRATO_PF"
          )
        }
      >
        <div>
          <strong>
            Contrato de crédito
          </strong>

          <span>
            Documento contractual
          </span>
        </div>

        <strong>
          Ver documento →
        </strong>
      </button>

      <button
        type="button"
        onClick={() =>
          abrirDocumento(
            "TABLA_AMORTIZACION"
          )
        }
      >
        <div>
          <strong>
            Tabla de amortización
          </strong>

          <span>
            Calendario contractual
          </span>
        </div>

        <strong>
          Ver documento →
        </strong>
      </button>

      <button
        type="button"
        onClick={() =>
          abrirDocumento(
            "PAGARE"
          )
        }
      >
        <div>
          <strong>
            Pagaré
          </strong>

          <span>
            Documento contractual
          </span>
        </div>

        <strong>
          Ver documento →
        </strong>
      </button>

      <button
        type="button"
        onClick={() =>
          abrirDocumento(
            "DOMICILIACION"
          )
        }
      >
        <div>
          <strong>
            Autorización de domiciliación
          </strong>

          <span>
            Documento contractual
          </span>
        </div>

        <strong>
          Ver documento →
        </strong>
      </button>
    </div>
  </div>
)}


<div
  className="card"
  style={{ marginTop: 24 }}
>
  <SectionDivider titulo="Información financiera" />

  <div
    style={{
      display: "flex",
      gap: 10,
      marginBottom: 24,
      flexWrap: "wrap",
    }}
  >
    <button
      type="button"
      onClick={() =>
        setPestanaFinanciera("estado_cuenta")
      }
      style={{
        padding: "12px 18px",
        borderRadius: 10,
        border: "1px solid #dce2ea",
        background:
          pestanaFinanciera === "estado_cuenta"
            ? "#142033"
            : "#fff",
        color:
          pestanaFinanciera === "estado_cuenta"
            ? "#fff"
            : "#142033",
        fontWeight: 750,
        cursor: "pointer",
      }}
    >
      Estado de cuenta
    </button>

    <button
      type="button"
      onClick={() =>
        setPestanaFinanciera("calendario")
      }
      style={{
        padding: "12px 18px",
        borderRadius: 10,
        border: "1px solid #dce2ea",
        background:
          pestanaFinanciera === "calendario"
            ? "#142033"
            : "#fff",
        color:
          pestanaFinanciera === "calendario"
            ? "#fff"
            : "#142033",
        fontWeight: 750,
        cursor: "pointer",
      }}
    >
      Calendario de pagos
    </button>
  </div>

  {pestanaFinanciera === "estado_cuenta" && (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
          marginBottom: 24,
        }}
      >
        <div className="card">
          <div style={{ color: "var(--muted)" }}>
            Capital pendiente
          </div>

          <h2 style={{ marginBottom: 0 }}>
            {moneda(credito?.saldo_capital)}
          </h2>
        </div>

        <div className="card">
          <div style={{ color: "var(--muted)" }}>
            Próximo pago
          </div>

          <h2 style={{ marginBottom: 0 }}>
            {proximoPago
              ? moneda(montoProximoPago)
              : "Sin pago pendiente"}
          </h2>
        </div>
      </div>

      <SectionDivider titulo="Movimientos registrados" />

      {pagos.length === 0 ? (
        <div className="notice">
          Todavía no hay pagos registrados
          para este crédito.
        </div>
      ) : (
        [...pagos]
          .sort(
            (a, b) =>
              new Date(b.fecha_pago) -
              new Date(a.fecha_pago)
          )
          .map((pago) => (
            <div
              className="summaryRow"
              key={pago.id}
            >
              <div>
                <strong>
                  {fechaMX(pago.fecha_pago)}
                </strong>

                <div
                  style={{
                    color: "var(--green)",
                    marginTop: 5,
                    fontWeight: 700,
                  }}
                >
                  {pago.origen === 'MERCADO_PAGO'
                    ? 'Pago acreditado por Mercado Pago'
                    : 'Pago recibido'}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                <strong>
                  {moneda(pago.monto)}
                </strong>

                <div
                  style={{
                    color: "var(--muted)",
                    marginTop: 5,
                  }}
                >
                  Movimiento registrado
                </div>
              </div>
            </div>
          ))
      )}

      <p
        style={{
          marginTop: 20,
          fontSize: 12,
          color: "var(--muted)",
        }}
      >
        Información de consulta basada en los
        movimientos registrados del crédito.
        El capital pendiente no incluye
        necesariamente todos los intereses,
        impuestos o cargos exigibles.
      </p>
    </div>
  )}

  {pestanaFinanciera === "calendario" && (
    <div>
      <SectionDivider titulo="Calendario de pagos" />

      {calendario.length === 0 ? (
        <div className="notice">
          No encontramos el calendario
          de pagos de este crédito.
        </div>
      ) : (
        [...calendario]
          .sort(
            (a, b) =>
              Number(a.numero_pago) -
              Number(b.numero_pago)
          )
          .map((cuota) => {
            const total = Number(
              cuota.pago_total || 0
            );

            const pagado = Number(
              cuota.monto_pagado || 0
            );

            const pendiente = Math.max(
              0,
              total - pagado
            );

            return (
              <div
                className="summaryRow"
                key={cuota.id}
              >
                <div>
                  <strong>
                    Pago #{cuota.numero_pago}
                  </strong>

                  <div
                    style={{
                      marginTop: 5,
                      color: "var(--muted)",
                    }}
                  >
                    {fechaMX(
                      cuota.fecha_vencimiento
                    )}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <strong>
                    {moneda(pendiente)}
                  </strong>

                  <div
                    style={{
                      marginTop: 5,
                      color: "var(--muted)",
                    }}
                  >
                    {estadoPagoCliente(
                      cuota.estado,
                      cuota
                    )}
                  </div>
                </div>
              </div>
            );
          })
      )}
    </div>
  )}
</div>

  </Pagina>
</div>
  );
}

/* =========================================================
   LEGAL
========================================================= */

function UNE({ empresa }) {
  return (
    <Pagina
      titulo="Unidad Especializada de Atención a Usuarios"
      subtitulo="Información oficial para consultas, aclaraciones y reclamaciones."
    >
      <div className="card legalText">
        <SectionDivider titulo="UNE de TRISAL" />

        <Resumen
          titulo="Entidad"
          valor={empresa.razonSocial}
        />

        <Resumen
          titulo="Domicilio"
          valor={empresa.uneDireccion}
        />

        <Resumen
          titulo="Teléfono UNE"
          valor={empresa.uneTelefono}
        />

        <Resumen
          titulo="Correo UNE"
          valor={empresa.uneCorreo}
        />

        <Resumen
          titulo="Horario de atención"
          valor={empresa.uneHorario}
        />

        <Resumen
          titulo="Entidad federativa"
          valor={empresa.uneEntidad}
        />

        <Resumen
          titulo="Sucursales u oficinas de atención"
          valor={empresa.uneSucursales}
        />

        <Resumen
          titulo="Medio de recepción o canal"
          valor={empresa.uneCanal}
        />

        <div className="legalActions">
          <a
            className="legalActionPrimary"
            href={`tel:${empresa.uneTelefono}`}
          >
            Llamar a la UNE
          </a>

          <a
            className="legalActionSecondary"
            href={`mailto:${empresa.uneCorreo}`}
          >
            Escribir a la UNE
          </a>
        </div>
      </div>

      <div className="card legalText">
        <SectionDivider titulo="CONDUSEF" />

        <Resumen
          titulo="Teléfono"
          valor={empresa.condusefTelefono}
        />

        <Resumen
          titulo="Correo"
          valor={empresa.condusefCorreo}
        />

        <div className="legalActions">
          <a
            className="legalActionPrimary"
            href="https://www.condusef.gob.mx/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Consultar sitio de CONDUSEF
          </a>
        </div>
      </div>
    </Pagina>
  );
}

function Normatividad({ empresa }) {
  return (
    <Pagina
      titulo="Normatividad"
      subtitulo="Información legal e institucional de TRISAL."
    >
      <div className="card legalText">
        <SectionDivider titulo="Información de la entidad" />

        <Resumen
          titulo="Razón social"
          valor={empresa.razonSocial}
        />

        <Resumen
          titulo="Domicilio"
          valor={empresa.direccion}
        />

        <Resumen
          titulo="Página de internet"
          valor="trisalmx.com"
        />
      </div>

      <div className="card legalText">
        <SectionDivider titulo="Registro de contrato de adhesión" />

        <Resumen
          titulo="RECA"
          valor={empresa.reca}
        />

        <p>
          Los contratos de adhesión utilizados por TRISAL se encuentran
          registrados conforme a las disposiciones aplicables.
        </p>
      </div>

      <div className="card legalText">
        <SectionDivider titulo="Supervisión" />

        <p>
          {empresa.razonSocial} es una Sociedad Financiera de Objeto
          Múltiple, Entidad No Regulada (SOFOM, E.N.R.).
        </p>

        <p>
          Para la constitución y operación de {empresa.razonSocial} con
          tal carácter, no requiere autorización de la Secretaría de
          Hacienda y Crédito Público.
        </p>

        <p>
          {empresa.razonSocial} se encuentra sujeta a la supervisión de
          la Comisión Nacional Bancaria y de Valores únicamente para
          efectos de lo dispuesto por el artículo 56 de la Ley General
          de Organizaciones y Actividades Auxiliares del Crédito.
        </p>
      </div>
    </Pagina>
  );
}

function Buro() {
  return (
    <Pagina
      titulo="Buró de Entidades Financieras"
      subtitulo="Información para conocer y comparar entidades financieras."
    >
      <div className="card legalText">
        <div className="buroLogoMock">
          BURÓ DE ENTIDADES FINANCIERAS
        </div>

        <SectionDivider titulo="¿Qué es el Buró de Entidades Financieras?" />

        <p>
          Es una herramienta de consulta y difusión con la que podrás
          conocer los productos que ofrecen las entidades financieras,
          sus comisiones y tasas, las reclamaciones de los usuarios,
          las prácticas no sanas en que incurren, las sanciones
          administrativas que les han impuesto, las cláusulas abusivas
          de sus contratos y otra información que resulte relevante
          para informarte sobre su desempeño.
        </p>

        <p>
          Con el Buró de Entidades Financieras, se logrará saber quién
          es quién en bancos, seguros, sociedades financieras de objeto
          múltiple, cajas de ahorro, afores, entre otras entidades.
        </p>

        <p>
          Con ello, podrás comparar y evaluar a las entidades
          financieras, sus productos y servicios y tendrás mayores
          elementos para elegir lo que más te convenga.
        </p>

        <p>
          Esta información te será útil para elegir un producto
          financiero y también para conocer y usar mejor los que ya
          tienes.
        </p>

        <p>
          Este Buró de Entidades Financieras, es una herramienta que
          puede contribuir al crecimiento económico del país, al
          promover la competencia entre las instituciones financieras;
          que impulsará la transparencia al revelar información a los
          usuarios sobre el desempeño de éstas y los productos que
          ofrecen y que va a facilitar un manejo responsable de los
          productos y servicios financieros al conocer a detalle sus
          características.
        </p>

        <p>
          Lo anterior, podrá derivar en un mayor bienestar social,
          porque al conjuntar en un solo espacio tan diversa
          información del sistema financiero, el usuario tendrá más
          elementos para optimizar su presupuesto, para mejorar sus
          finanzas personales, para utilizar correctamente los créditos
          que fortalecerán su economía y obtener los seguros que la
          protejan, entre otros aspectos.
        </p>

        <a
          className="legalLink"
          href="https://www.buro.gob.mx/"
          target="_blank"
          rel="noreferrer"
        >
          Consultar Buró de Entidades Financieras →
        </a>
      </div>
    </Pagina>
  );
}

function Privacidad({ empresa }) {
  return (
    <Pagina
      titulo="Aviso de privacidad"
      subtitulo="Información sobre el tratamiento de datos personales."
    >
      <div className="card legalText privacyCard">
        <SectionDivider titulo="Responsable" />

        <p>
          {empresa.razonSocial}, con domicilio en {empresa.direccion},
          es responsable del tratamiento de los datos personales que
          recabe.
        </p>

        <SectionDivider titulo="Aviso de Privacidad" />

        <p>
          Consulta nuestro Aviso de Privacidad integral para conocer
          las finalidades del tratamiento de tus datos personales,
          transferencias, mecanismos para ejercer derechos ARCO,
          medios de contacto y demás información aplicable.
        </p>

        <a
          className="privacyDocumentLink"
          href="/aviso-privacidad-trisal-v1.pdf"
          target="_blank"
          rel="noopener noreferrer"
        >
          Aviso de Privacidad
        </a>

        <div className="privacyDocumentInfo">
          <span>
            Consulta el Aviso de Privacidad de TRISAL antes de
            proporcionar o autorizar el tratamiento de tus datos.
          </span>
        </div>
      </div>
    </Pagina>
  );
}

/* =========================================================
   COMPONENTES
========================================================= */

function Pagina({
  titulo,
  subtitulo,
  children,
}) {
  return (
    <section className="page fadeUp">
      <header className="pageTitle">
        <h1>{titulo}</h1>

        {subtitulo && <p>{subtitulo}</p>}
      </header>

      {children}
    </section>
  );
}

/* =========================================================
   TRACKER CLICKEABLE
========================================================= */

function Tracker({
  pasoActual,
  pasoMaximo,
  navegarPorTracker,
  estadoSolicitud,
  requiereGarantia = false,
}) {
  /*
    Si NO requiere garantía:
    1 Simula
    2 Solicitud
    3 Revisión
    4 Oferta
    5 Firma

    Si SÍ requiere garantía:
    1 Simula
    2 Solicitud
    3 Revisión
    4 Garantía
    5 Oferta
    6 Firma
  */

  const pasosVisibles =
    requiereGarantia === true
      ? [
          {
            numero: 1,
            numeroReal: 1,
            nombre: "Simula",
          },
          {
            numero: 2,
            numeroReal: 2,
            nombre: "Solicitud",
          },
          {
            numero: 3,
            numeroReal: 3,
            nombre: "Revisión",
          },
          {
            numero: 4,
            numeroReal: 4,
            nombre: "Garantía",
          },
          {
            numero: 5,
            numeroReal: 5,
            nombre: "Oferta",
          },
          {
            numero: 6,
            numeroReal: 6,
            nombre: "Firma",
          },
        ]
      : [
          {
            numero: 1,
            numeroReal: 1,
            nombre: "Simula",
          },
          {
            numero: 2,
            numeroReal: 2,
            nombre: "Solicitud",
          },
          {
            numero: 3,
            numeroReal: 3,
            nombre: "Revisión",
          },
          {
            numero: 4,
            numeroReal: 5,
            nombre: "Oferta",
          },
          {
            numero: 5,
            numeroReal: 6,
            nombre: "Firma",
          },
        ];

  /*
    pasoActual continúa usando la numeración
    interna de la aplicación.

    Convertimos esa numeración al número
    que debe ver el usuario.
  */

  function obtenerPasoVisual(numeroReal) {
    const encontrado =
      pasosVisibles.find(
        (paso) =>
          paso.numeroReal === numeroReal
      );

    return encontrado?.numero || 1;
  }

  const pasoVisualActual =
    obtenerPasoVisual(pasoActual);

function bloqueado(paso) {
  /*
    REGLA PRINCIPAL:
    después de enviar la solicitud,
    el estado del backend controla qué
    etapas puede abrir el cliente.
  */

  if (
    estadoSolicitud === "SUBMITTED" ||
    estadoSolicitud === "IN_REVIEW"
  ) {
    /*
      Mientras está en revisión:

      - Simula / Solicitud quedan cerradas.
      - Revisión es accesible.
      - Garantía sólo se habilita si
        Backoffice la solicitó.
      - Oferta y Firma permanecen bloqueadas.
    */

    if (paso.numeroReal === 3) {
      return false;
    }

    if (
      paso.numeroReal === 4 &&
      requiereGarantia === true
    ) {
      return false;
    }

    return true;
  }

  /*
    APPROVED significa que Backoffice
    ya autorizó llegar a Oferta.

    Si hubo garantía, también permitimos
    consultar esa etapa.
  */
  if (estadoSolicitud === "APPROVED") {
    if (paso.numeroReal < 3) {
      return true;
    }

    if (paso.numeroReal === 3) {
      return false;
    }

    if (paso.numeroReal === 4) {
      return requiereGarantia !== true;
    }

    if (paso.numeroReal === 5) {
      return false;
    }

    /*
      Firma todavía NO.
      Primero el cliente debe aceptar
      la oferta y entrar en contratación.
    */
    if (paso.numeroReal >= 6) {
      return true;
    }
  }

  /*
    Una vez iniciada la contratación,
    Oferta y Firma ya forman parte
    del flujo permitido.
  */
  if (
    estadoSolicitud === "CONTRACTING" ||
    estadoSolicitud === "READY_TO_DISBURSE" ||
    estadoSolicitud === "SIGNED" ||
    estadoSolicitud === "DISBURSED"
  ) {
    if (paso.numeroReal < 3) {
      return true;
    }

    return false;
  }

  /*
    DRAFT:
    usamos el avance normal del formulario.
  */
  if (paso.numeroReal > pasoMaximo) {
    return true;
  }

  return false;
}

  return (
    <>
      <div className="desktopTracker">
        {pasosVisibles.map(
          (paso, index) => {
            const completado =
              paso.numero <
              pasoVisualActual;

            const actual =
              paso.numero ===
              pasoVisualActual;

            const disabled =
              bloqueado(paso);

            return (
              <div
                className="trackerItem"
                key={paso.numeroReal}
              >
                <button
                  type="button"
                  disabled={disabled}
                  className={
                    completado
                      ? "trackerDot completed trackerClickable"
                      : actual
                      ? "trackerDot current trackerClickable"
                      : disabled
                      ? "trackerDot trackerDisabled"
                      : "trackerDot trackerClickable"
                  }
                  onClick={() =>
                    navegarPorTracker(
                      paso.numeroReal
                    )
                  }
                  title={
                    disabled
                      ? "Completa primero las etapas anteriores"
                      : `Ir a ${paso.nombre}`
                  }
                >
                  {completado
                    ? "✓"
                    : paso.numero}
                </button>

                <button
                  type="button"
                  disabled={disabled}
                  className={
                    actual
                      ? "trackerTextButton trackerTextActive"
                      : disabled
                      ? "trackerTextButton trackerTextDisabled"
                      : "trackerTextButton"
                  }
                  onClick={() =>
                    navegarPorTracker(
                      paso.numeroReal
                    )
                  }
                >
                  {paso.nombre}
                </button>

                {index <
                  pasosVisibles.length -
                    1 && (
                  <div
                    className={
                      completado
                        ? "trackerLine completedLine"
                        : "trackerLine"
                    }
                  />
                )}
              </div>
            );
          }
        )}
      </div>

      <div className="mobileTracker">
        <div className="mobileTrackerHeader">
          <strong>
            Paso {pasoVisualActual} de{" "}
            {pasosVisibles.length}
          </strong>

          <span>
            {
              pasosVisibles[
                pasoVisualActual - 1
              ]?.nombre
            }
          </span>
        </div>

        <div className="mobileProgress">
          <div
            className="mobileProgressFill"
            style={{
              width: `${
                (pasoVisualActual /
                  pasosVisibles.length) *
                100
              }%`,
            }}
          />
        </div>

        <div
          className="mobileStepButtons"
          style={{
            gridTemplateColumns: `repeat(${pasosVisibles.length}, 1fr)`,
          }}
        >
          {pasosVisibles.map(
            (paso) => {
              const disabled =
                bloqueado(paso);

              return (
                <button
                  key={paso.numeroReal}
                  type="button"
                  disabled={disabled}
                  className={
                    paso.numero ===
                    pasoVisualActual
                      ? "mobileStepButton mobileStepCurrent"
                      : paso.numero <
                        pasoVisualActual
                      ? "mobileStepButton mobileStepCompleted"
                      : "mobileStepButton"
                  }
                  onClick={() =>
                    navegarPorTracker(
                      paso.numeroReal
                    )
                  }
                >
                  {paso.numero}
                </button>
              );
            }
          )}
        </div>
      </div>
    </>
  );
}


function Campo({
  label,
  campo,
  value = "",
  onChange,
  type = "text",
  placeholder = "",
}) {
  const { reglas } = useContext(RequisitosPortalContext);
  const modo = reglaPortal(reglas, campo, label.trim().endsWith('*'));
  const etiqueta = tituloSegunRegla(label, modo);
  const [mostrarPassword, setMostrarPassword] =
    useState(false);

  const esPassword = type === "password";
  if (modo === 'OCULTO') return null;

  return (
    <label className="field">
      <span>{etiqueta}</span>

      <div
        className={
          esPassword
            ? "passwordFieldWrapper"
            : undefined
        }
      >
        <input
          type={
            esPassword
              ? mostrarPassword
                ? "text"
                : "password"
              : type
          }
          value={value}
          required={modo === 'OBLIGATORIO'}
          placeholder={placeholder}
          autoComplete={
            esPassword
              ? "current-password"
              : undefined
          }
          onChange={(e) =>
            onChange?.(e.target.value)
          }
        />

        {esPassword && (
          <button
            type="button"
            className="passwordToggle"
            onClick={() =>
              setMostrarPassword((prev) => !prev)
            }
            aria-label={
              mostrarPassword
                ? "Ocultar contraseña"
                : "Mostrar contraseña"
            }
            aria-pressed={mostrarPassword}
            title={
              mostrarPassword
                ? "Ocultar contraseña"
                : "Mostrar contraseña"
            }
          >
            {mostrarPassword ? (
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 3l18 18" />
                <path d="M10.6 5.2A10.8 10.8 0 0 1 12 5c5.5 0 9.5 7 9.5 7a15 15 0 0 1-3.2 4.1" />
                <path d="M6.1 6.1C3.8 7.6 2.5 12 2.5 12S6.5 19 12 19c1.5 0 2.9-.4 4.1-1" />
                <path d="M10 10a2.8 2.8 0 0 0 4 4" />
              </svg>
            ) : (
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 12S6.5 5 12 5s9.5 7 9.5 7-4 7-9.5 7-9.5-7-9.5-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        )}
      </div>
    </label>
  );
}

function Select({
  label,
  campo,
  value,
  onChange,
  opciones,
}) {
  const { reglas } = useContext(RequisitosPortalContext);
  const modo = reglaPortal(reglas, campo, label.trim().endsWith('*'));
  if (modo === 'OCULTO') return null;
  return (
    <label className="field">
      <span>{tituloSegunRegla(label, modo)}</span>

      <select
        required={modo === 'OBLIGATORIO'}
        value={value}
        onChange={(e) =>
          onChange(e.target.value)
        }
      >
        {opciones.map((opcion) => (
          <option
            key={opcion}
            value={opcion}
          >
            {opcion || "Selecciona"}
          </option>
        ))}
      </select>
    </label>
  );
}

function Upload({
  titulo,
  campo,
  archivo,
  onChange,
}) {
  const { reglas } = useContext(RequisitosPortalContext);
  const modo = reglaPortal(reglas, campo, titulo.trim().endsWith('*'));
  const tituloVisible = tituloSegunRegla(titulo, modo);
  const estado = archivo?.estado || "";

  const [abriendo, setAbriendo] = useState(false);

  const textoEstado =
    estado === "UPLOADING"
      ? "Subiendo..."
      : estado === "PENDING"
      ? "Pendiente de revisión"
      : estado === "APPROVED"
      ? "Documento aprobado"
      : estado === "REJECTED"
      ? "Documento rechazado · debes reemplazarlo"
      : "";

  const puedeVer =
    Boolean(archivo?.storagePath) &&
    estado !== "REJECTED" &&
    estado !== "UPLOADING";

  const debeReemplazar = estado === "REJECTED";
  const yaTieneDocumento = estado === "PENDING" || estado === "APPROVED";

  async function verDocumento() {
    if (!archivo?.storagePath || abriendo) return;

    try {
      setAbriendo(true);

      const { data, error } = await supabase.storage
        .from(DOCUMENTOS_BUCKET)
        .createSignedUrl(archivo.storagePath, 300);

      if (error) throw error;

      if (!data?.signedUrl) {
        throw new Error("No se pudo generar el enlace temporal.");
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      console.error("No se pudo abrir el documento:", error);
      alert("No se pudo abrir el documento. Intenta nuevamente.");
    } finally {
      setAbriendo(false);
    }
  }

  return (
    <div className="uploadWrapper">
      <div
        className={
          estado === "REJECTED"
            ? "upload uploadRejected"
            : estado === "APPROVED"
            ? "upload uploadApproved"
            : "upload"
        }
      >
        <div className="uploadIcon">
          {estado === "APPROVED" ? "✓" : estado === "REJECTED" ? "!" : "↑"}
        </div>

        <div className="uploadInfo">
          <strong>{titulo}</strong>

          {/*
            Si el documento fue rechazado ya no lo mostramos como
            documento vigente al cliente. El archivo histórico sigue
            guardado para Backoffice/auditoría.
          */}
          {estado === "REJECTED" ? (
            <span>Debes cargar un documento nuevo.</span>
          ) : (
            <span>
              {archivo?.name || "PDF, JPG o PNG · Máx. 15 MB"}
            </span>
          )}

          {textoEstado && (
            <span
              className={
                estado === "APPROVED"
                  ? "documentStatus documentApproved"
                  : estado === "REJECTED"
                  ? "documentStatus documentRejected"
                  : estado === "UPLOADING"
                  ? "documentStatus documentUploading"
                  : "documentStatus documentPending"
              }
            >
              {textoEstado}
            </span>
          )}
        </div>

        <div className="uploadButtons">
          {puedeVer && (
            <button
              type="button"
              className="viewDocumentButton"
              disabled={abriendo}
              onClick={verDocumento}
            >
              {abriendo ? "Abriendo..." : "Ver documento"}
            </button>
          )}

          {/*
            La versión vigente pendiente/aprobada se conserva tal cual.
            Sólo pedimos reemplazo directo cuando fue rechazada o cuando
            todavía no existe archivo.
          */}
          {(!yaTieneDocumento || debeReemplazar || estado === "UPLOADING") && (
            <label className="uploadAction uploadActionLabel">
              {estado === "UPLOADING"
                ? "Subiendo..."
                : debeReemplazar
                ? "Subir nuevo"
                : "Seleccionar"}

              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                disabled={estado === "UPLOADING"}
                onChange={(e) => {
                  const nuevoArchivo = e.target.files?.[0];
                  onChange(nuevoArchivo);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      </div>

      {estado === "REJECTED" && (
        <div className="documentObservation">
          <strong>Necesitamos que reemplaces este documento.</strong>
          {archivo?.observaciones ? (
            <span> Motivo: {archivo.observaciones}</span>
          ) : (
            <span> El documento no pasó la revisión.</span>
          )}
        </div>
      )}
    </div>
  );
}

function CheckControl({
  texto,
  checked,
  onChange,
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) =>
          onChange(e.target.checked)
        }
      />

      <span>{texto}</span>
    </label>
  );
}

function NavButtons({
  atras,
  continuar,
  textoContinuar = "Continuar",
  disabled = false,
}) {
  return (
    <div className="navigation">
      <button
        className="secondary backButton"
        onClick={atras}
      >
        ← Regresar
      </button>

      <button
        className="primary"
        onClick={continuar}
        disabled={disabled}
      >
        {textoContinuar}
      </button>
    </div>
  );
}

function SectionDivider({ titulo }) {
  return (
    <div className="sectionDivider">
      <h3>{titulo}</h3>
      <div />
    </div>
  );
}

function Resumen({
  titulo,
  valor,
}) {
  return (
    <div className="summaryRow">
      <span>{titulo}</span>
      <strong>{valor || "-"}</strong>
    </div>
  );
}

function SummaryCard({
  titulo,
  valor,
}) {
  return (
    <div className="summaryCard">
      <span>{titulo}</span>
      <strong>{valor || "-"}</strong>
    </div>
  );
}

function OfertaDato({
  titulo,
  valor,
}) {
  return (
    <div className="offerData">
      <span>{titulo}</span>
      <strong>{valor}</strong>
    </div>
  );
}

function Documento({
  titulo,
  onVer,
  disponible = true,
}) {
  return (
    <div className="document">
      <div>
        <strong>{titulo}</strong>

        <span>
          {disponible
            ? "Documento generado"
            : "Pendiente de generación"}
        </span>
      </div>

      <button
        type="button"
        onClick={onVer}
        disabled={!disponible}
      >
        Ver
      </button>
    </div>
  );
}

function MiniStep({
  numero,
  texto,
}) {
  return (
    <div className="miniStep">
      <span>{numero}</span>
      <strong>{texto}</strong>
    </div>
  );
}

function ProductData({
  titulo,
  valor,
}) {
  return (
    <div className="productData">
      <span>{titulo}</span>
      <strong>{valor}</strong>
    </div>
  );
}

function RequirementList({ items }) {
  return (
    <div className="requirementList">
      {items.map((item) => (
        <div
          className="requirement"
          key={item}
        >
          <span>✓</span>
          <p>{item}</p>
        </div>
      ))}
    </div>
  );
}

function Footer({
  empresa,
  ir,
}) {
  return (
    <footer className="legalFooter">
      <div className="footerContent">
        <div className="footerBrand">
          <img
            src="/logo-trisal.jpeg"
            alt="TRISAL"
          />

          <strong>TRISAL</strong>
        </div>

        <div className="footerLegal">
          <p>
            Para la constitución y operación de{" "}
            {empresa.razonSocial} con tal carácter, no requiere de
            autorización de la Secretaría de Hacienda y Crédito
            Público.
          </p>

          <p>
            {empresa.razonSocial} se encuentra sujeta a la
            supervisión de la Comisión Nacional Bancaria y de
            Valores, únicamente para efectos de lo dispuesto por
            el artículo 56 de la Ley General de Organizaciones y
            Actividades Auxiliares del Crédito.
          </p>
        </div>

        <div className="footerLinks">
          <button
            type="button"
            onClick={() => ir("une")}
          >
            UNE
          </button>

          <button
            type="button"
            onClick={() => ir("normatividad")}
          >
            Normatividad
          </button>

          <button
            type="button"
            onClick={() => ir("buro")}
          >
            Buró de Entidades Financieras
          </button>

          <button
            type="button"
            onClick={() => ir("privacidad")}
          >
            Aviso de privacidad
          </button>
        </div>
      </div>

      <div className="regulatoryFooter">
        <span className="regulatoryFooterTitle">
          Información y autoridades financieras
        </span>

        <div className="regulatoryLogos">
          <a
            className="regulatoryLogoLink"
            href="https://www.condusef.gob.mx/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="CONDUSEF"
          >
            <img
              src="/logo-condusef.jpg"
              alt="CONDUSEF"
              className="regulatoryLogo regulatoryLogoCondusef"
            />
          </a>

          <a
            className="regulatoryLogoLink"
            href="https://www.gob.mx/cnbv"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Comisión Nacional Bancaria y de Valores"
          >
            <img
              src="/logo-cnbv.png"
              alt="Comisión Nacional Bancaria y de Valores"
              className="regulatoryLogo regulatoryLogoCnbv"
            />
          </a>
        </div>
      </div>
    </footer>
  );
}

/* =========================================================
   CÁLCULOS
========================================================= */

function calcularPago(
  monto,
  tasaAnual,
  plazo
) {
  if (!monto || !plazo) {
    return 0;
  }

  const tasaMensual =
    tasaAnual / 100 / 12;

  if (tasaMensual === 0) {
    return monto / plazo;
  }

  return (
    (monto * tasaMensual) /
    (1 -
      Math.pow(
        1 + tasaMensual,
        -plazo
      ))
  );
}

function moneda(valor) {
  return Number(valor || 0).toLocaleString(
    "es-MX",
    {
      style: "currency",
      currency: "MXN",
    }
  );
}

/* =========================================================
   CSS
========================================================= */

const css = `
:root {
  --navy: #111a2a;
  --navy2: #17243a;
  --gold: #9c7427;
  --goldHover: #b18632;
  --green: #1c815c;

  --text: #151c2a;
  --muted: #667489;
  --bg: #f6f6f3;
  --white: #ffffff;
  --border: #dfe4ea;

  --shadow:
    0 10px 32px rgba(15, 23, 42, .055);
}

* {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

body {
  margin: 0;

  background:
    radial-gradient(
      circle at 100% 0%,
      rgba(156,116,39,.055),
      transparent 31%
    ),
    var(--bg);

  color: var(--text);

  font-family:
    Inter,
    Arial,
    sans-serif;

  text-align: left;
}

button,
input,
select {
  font-family: inherit;
}

button {
  transition:
    transform .18s ease,
    box-shadow .18s ease,
    background .18s ease;
}

button:not(:disabled):hover {
  transform: translateY(-1px);
}

button:disabled {
  cursor: default;
}

.app {
  min-height: 100vh;
}

/* =========================================================
   LOADING
========================================================= */

.loadingScreen {
  min-height: 100vh;

  display: flex;
  flex-direction: column;

  justify-content: center;
  align-items: center;

  gap: 10px;
}

.loadingScreen strong {
  color: #0a326f;

  font-size: 42px;

  letter-spacing: .05em;
}

.loadingScreen span {
  color: var(--muted);
}

/* =========================================================
   HEADER
========================================================= */

.header {
  min-height: 92px;

  position: sticky;
  top: 0;

  z-index: 100;

  display: flex;

  align-items: center;
  justify-content: space-between;

  padding-left:
    max(
      32px,
      calc((100vw - 1240px) / 2)
    );

  padding-right:
    max(
      32px,
      calc((100vw - 1240px) / 2)
    );

  background: rgba(255,255,255,.97);

  backdrop-filter: blur(14px);

  border-bottom:
    1px solid rgba(17,26,42,.05);
}

.logoButton {
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
}

.logo {
  width: 112px;
  display: block;
}

.desktopNav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.navButton {
  border: 0;

  background: transparent;

  color: #354052;

  padding: 13px 15px;

  border-radius: 9px;

  font-size: 15.5px;
  font-weight: 750;

  cursor: pointer;
}

.navButton:hover {
  background: #f0f2f5;
}

.navCta,
.goldButton {
  border: 0;

  background: var(--gold);

  color: white;

  border-radius: 10px;

  padding: 14px 19px;

  font-size: 15.5px;
  font-weight: 850;

  cursor: pointer;
}

.navCta:hover,
.goldButton:hover {
  background: var(--goldHover);
}

.sessionUser {
  display: flex;
  flex-direction: column;

  justify-content: center;

  margin: 0 6px 0 10px;

  line-height: 1.15;

  white-space: nowrap;
}

.sessionUser span {
  color: var(--muted);

  font-size: 10px;
  font-weight: 650;
}

.sessionUser strong {
  margin-top: 2px;

  color: var(--navy);

  font-size: 13px;
  font-weight: 850;
}

.logoutButton {
  border: 1px solid #d7dde5;

  background: white;

  color: var(--navy);

  border-radius: 10px;

  padding: 12px 15px;

  font-weight: 750;

  cursor: pointer;
}

.hamburger {
  display: none;
}

.legalDropdown {
  position: relative;
}

.legalMenu {
  position: absolute;

  top: 50px;
  right: 0;

  width: 265px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 13px;

  padding: 8px;

  box-shadow:
    0 18px 45px rgba(15,23,42,.13);
}

.legalMenu button {
  width: 100%;

  display: block;

  border: 0;

  background: transparent;

  color: var(--text);

  text-align: left;

  padding: 11px 12px;

  border-radius: 8px;

  cursor: pointer;

  font-weight: 700;
}

.legalMenu button:hover {
  background: #f3f4f6;
}

/* =========================================================
   PAGE
========================================================= */

.container {
  width:
    min(
      1240px,
      calc(100% - 64px)
    );

  margin: 0 auto;

  padding: 58px 0 100px;
}

.page {
  width: 100%;
}

.pageTitle {
  width: 100%;

  margin: 0 0 35px;

  text-align: left;
}

.pageTitle h1 {
  max-width: 920px;

  margin: 0;

  color: var(--text);

  font-size:
    clamp(
      40px,
      4vw,
      56px
    );

  line-height: 1.03;

  letter-spacing: -.038em;

  text-align: left;
}

.pageTitle p {
  max-width: 810px;

  margin: 10px 0 0;

  color: var(--muted);

  font-size: 18px;

  line-height: 1.55;

  text-align: left;
}

.fadeUp {
  animation:
    fadeUp .48s ease both;
}

@keyframes fadeUp {
  from {
    opacity: 0;
    transform: translateY(16px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* =========================================================
   ERRORS
========================================================= */

.globalError,
.globalInfo {
  width: 100%;

  display: flex;
  flex-direction: column;

  gap: 4px;

  margin-bottom: 25px;

  padding: 16px 19px;

  border-radius: 12px;
}

.globalError {
  background: #fff0f0;

  border: 1px solid #efc4c4;

  color: #912c2c;
}

.globalInfo {
  background: #edf5ff;

  border: 1px solid #ccdef3;

  color: #315e90;
}

/* =========================================================
   HERO
========================================================= */

.hero {
  min-height: 68vh;

  display: grid;

  grid-template-columns:
    minmax(0,1.35fr)
    minmax(350px,.65fr);

  gap: 70px;

  align-items: center;
}

.heroContent {
  text-align: left;
}

.eyebrow,
.cardEyebrow,
.productKicker,
.offerEyebrow {
  margin: 0;

  color: var(--gold);

  font-size: 12px;

  font-weight: 900;

  letter-spacing: .15em;
}

.hero h1 {
  max-width: 780px;

  margin: 14px 0 23px;

  color: var(--text);

  font-size:
    clamp(
      48px,
      5.5vw,
      73px
    );

  line-height: .99;

  letter-spacing: -.047em;

  text-align: left;
}

.heroText {
  max-width: 670px;

  margin: 0;

  color: var(--muted);

  font-size: 19px;

  line-height: 1.65;

  text-align: left;
}

.heroCard {
  background: white;

  padding: 31px;

  border: 1px solid var(--border);

  border-radius: 22px;

  box-shadow: var(--shadow);

  text-align: left;
}

.heroCard h2 {
  margin: 8px 0 20px;

  font-size: 27px;

  line-height: 1.2;
}

.miniStep {
  display: grid;

  grid-template-columns: 35px 1fr;

  gap: 12px;

  align-items: center;

  padding: 13px 0;

  border-bottom: 1px solid #edf0f3;
}

.miniStep > span {
  width: 34px;
  height: 34px;

  display: grid;
  place-items: center;

  background: var(--navy);

  color: white;

  border-radius: 50%;

  font-weight: 900;
}

.heroProductTag {
  display: inline-block;

  margin-top: 18px;

  padding: 7px 10px;

  background: #f3efe6;

  color: #73571d;

  border-radius: 8px;

  font-size: 12px;
  font-weight: 850;
}

/* =========================================================
   BUTTONS
========================================================= */

.primary,
.secondary,
.demoButton {
  min-height: 49px;

  border-radius: 10px;

  padding: 12px 20px;

  font-size: 15px;

  font-weight: 850;

  cursor: pointer;
}

.primary {
  border: 0;

  background: var(--navy);

  color: white;
}

.primary:hover {
  background: #202b3e;

  box-shadow:
    0 8px 22px rgba(17,26,42,.14);
}

.primary:disabled {
  opacity: .45;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.optionRow {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 10px;
}

.optionButton {
  min-width: 118px;
  min-height: 49px;

  border: 1px solid #c8d0db;
  background: white;
  color: var(--navy);

  border-radius: 10px;
  padding: 12px 18px;

  font-size: 15px;
  font-weight: 850;

  cursor: pointer;
}

.optionButton:hover {
  border-color: var(--gold);
  background: #fffdf8;
}

.optionButton.selectedOption {
  border-color: var(--gold);
  background: var(--gold);
  color: white;

  box-shadow:
    0 7px 18px rgba(156,116,39,.18);
}

.secondary {
  border: 1px solid #c8d0db;

  background: white;

  color: var(--navy);
}

.backButton {
  min-width: 130px;
}

.demoButton {
  border: 0;

  background: #e9edf2;

  color: #4a5668;
}

.buttonRow,
.navigation {
  display: flex;

  gap: 12px;

  margin-top: 26px;
}

.navigation {
  justify-content: space-between;

  align-items: center;
}

.formAction,
.bottomAction,
.demoArea {
  display: flex;

  justify-content: flex-start;

  margin-top: 26px;
}

.textLinkButton,
.linkButton {
  border: 0;

  background: transparent;

  color: #76591e;

  padding: 0;

  cursor: pointer;

  font-weight: 800;

  text-align: left;
}

.textLinkButton {
  padding-top: 20px;
}

.blockLink {
  display: block;

  margin-top: 18px;
}

.loginPrompt {
  display: flex;

  gap: 7px;

  align-items: center;

  margin-top: 20px;

  color: var(--muted);
}

/* =========================================================
   CARDS
========================================================= */

.card {
  width: 100%;

  background: white;

  padding: 30px;

  margin-bottom: 24px;

  border: 1px solid var(--border);

  border-radius: 18px;

  box-shadow: var(--shadow);

  text-align: left;
}

.reviewCard {
  padding: 34px;
}

.formCard {
  max-width: 830px;
}

.grid2 {
  display: grid;

  grid-template-columns:
    repeat(2,minmax(0,1fr));

  gap: 0 28px;
}

/* =========================================================
   FIELDS
========================================================= */

/* =========================================
   MOSTRAR / OCULTAR CONTRASEÑA
========================================= */

.passwordFieldWrapper {
  position: relative;
  width: 100%;
}

.passwordFieldWrapper input {
  width: 100%;
  padding-right: 55px;
}

.passwordToggle {
  position: absolute;
  top: 50%;
  right: 9px;
  transform: translateY(-50%);

  width: 39px;
  height: 39px;

  display: flex;
  align-items: center;
  justify-content: center;

  border: 0;
  border-radius: 8px;

  background: transparent;
  color: #667489;

  cursor: pointer;
}

.passwordToggle:hover {
  background: #f1f3f6;
  color: #111a2a;
  transform: translateY(-50%);
}

.passwordToggle:focus-visible {
  outline: 2px solid #9c7427;
  outline-offset: 2px;
}

.field {
  display: flex;

  flex-direction: column;

  gap: 8px;

  margin-bottom: 20px;

  color: #354052;

  font-weight: 750;

  text-align: left;
}

.field span,
.label {
  font-size: 15px;
}

.field input,
.field select {
  width: 100%;

  min-height: 51px;

  border: 1px solid #d1d8e2;

  border-radius: 10px;

  padding: 13px 15px;

  background: white;

  color: var(--text);

  font-size: 16px;

  outline: none;
}

.field input:focus,
.field select:focus {
  border-color: var(--gold);

  box-shadow:
    0 0 0 3px rgba(156,116,39,.09);
}

.sectionDivider {
  display: grid;

  grid-template-columns: auto 1fr;

  gap: 18px;

  align-items: center;

  margin: 10px 0 24px;
}

.sectionDivider h3 {
  margin: 0;

  font-size: 17px;

  color: var(--text);
}

.sectionDivider > div {
  height: 1px;

  background: var(--border);
}

/* =========================================================
   TRACKER
========================================================= */

.desktopTracker {
  display: flex;

  align-items: center;

  width: 100%;

  margin: 0 0 43px;
}

.trackerItem {
  flex: 1;

  min-width: 0;

  display: flex;

  align-items: center;
}

.trackerDot {
  width: 38px;
  height: 38px;

  flex-shrink: 0;

  display: grid;
  place-items: center;

  border: 2px solid #d2dae4;

  border-radius: 50%;

  color: #8b95a4;

  background: var(--bg);

  font-size: 14px;

  font-weight: 850;
}

.trackerClickable {
  cursor: pointer;
}

.trackerClickable:hover {
  border-color: var(--gold);

  box-shadow:
    0 0 0 4px rgba(156,116,39,.08);
}

.trackerDot.completed {
  background: var(--green);

  border-color: var(--green);

  color: white;
}

.trackerDot.current {
  background: var(--navy);

  border-color: var(--navy);

  color: white;
}

.trackerDisabled {
  opacity: .48;

  cursor: not-allowed;
}

.trackerTextButton {
  border: 0;

  background: transparent;

  margin-left: 9px;

  padding: 3px;

  color: #7d8999;

  font-size: 14px;

  cursor: pointer;

  white-space: nowrap;
}

.trackerTextButton:hover:not(:disabled) {
  color: var(--gold);
}

.trackerTextActive {
  color: var(--navy);

  font-weight: 850;
}

.trackerTextDisabled {
  opacity: .5;

  cursor: not-allowed;
}

.trackerLine {
  height: 2px;

  flex: 1;

  min-width: 10px;

  margin: 0 12px;

  background: #dde2e8;
}

.completedLine {
  background: var(--green);
}

.mobileTracker {
  display: none;
}

/* =========================================================
   HOW IT WORKS
========================================================= */

.simpleFlow {
  width: 100%;

  display: flex;

  flex-direction: column;

  gap: 13px;

  margin-bottom: 30px;
}

.simpleFlowCard {
  width: 100%;

  min-height: 95px;

  display: grid;

  grid-template-columns:
    54px
    minmax(190px,280px)
    minmax(0,1fr);

  gap: 25px;

  align-items: center;

  padding: 19px 25px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 16px;

  box-shadow:
    0 7px 23px rgba(15,23,42,.04);

  text-align: left;
}

.stepCircle {
  width: 48px;
  height: 48px;

  display: grid;
  place-items: center;

  background: var(--navy);

  color: white;

  border-radius: 13px;

  font-size: 18px;

  font-weight: 900;
}

.simpleFlowCard h3 {
  margin: 0;

  color: var(--text);

  font-size: 20px;

  line-height: 1.3;
}

.simpleFlowCard p {
  margin: 0;

  color: var(--muted);

  font-size: 16px;

  line-height: 1.5;
}

/* =========================================================
   PRODUCT
========================================================= */

.productHero {
  display: grid;

  grid-template-columns:
    minmax(0,1.5fr)
    minmax(230px,.5fr);

  gap: 50px;

  align-items: center;

  padding: 42px 45px;

  margin-bottom: 24px;

  background:
    linear-gradient(
      135deg,
      #111a2a 0%,
      #17263d 100%
    );

  border-radius: 20px;

  box-shadow:
    0 14px 35px rgba(15,23,42,.1);

  text-align: left;
}

.productHero h2 {
  max-width: 680px;

  margin: 10px 0 16px;

  color: white;

  font-size:
    clamp(
      29px,
      3.3vw,
      41px
    );

  line-height: 1.14;

  letter-spacing: -.025em;
}

.productHero p:not(.productKicker) {
  max-width: 720px;

  margin: 0;

  color: #d7dde7;

  font-size: 16px;

  line-height: 1.65;
}

.productHeroAction {
  display: flex;

  justify-content: flex-end;
}

.productHeroAction button {
  width: 100%;

  max-width: 230px;

  min-height: 55px;
}

.productDataGrid {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 15px;

  margin-bottom: 22px;
}

.productData {
  min-height: 120px;

  display: flex;

  flex-direction: column;

  justify-content: center;

  align-items: flex-start;

  padding: 21px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 14px;

  box-shadow:
    0 7px 22px rgba(15,23,42,.04);
}

.productData span {
  color: var(--muted);

  font-size: 13px;

  margin-bottom: 8px;
}

.productData strong {
  color: var(--text);

  font-size: 17px;

  line-height: 1.4;
}

.catPublicCard {
  display: grid;

  grid-template-columns:
    minmax(200px,.7fr)
    minmax(190px,.6fr)
    minmax(0,1.7fr);

  gap: 28px;

  align-items: center;

  margin-bottom: 22px;

  padding: 24px 27px;

  background: #f4efe4;

  border: 1px solid #dfd3b8;

  border-left: 5px solid var(--gold);

  border-radius: 13px;
}

.catLabel {
  display: block;

  color: #75571b;

  margin-bottom: 6px;

  font-size: 12px;

  font-weight: 900;

  letter-spacing: .12em;
}

.catPublicCard strong {
  color: var(--text);

  font-size: 25px;
}

.catMeta {
  display: flex;

  flex-direction: column;

  gap: 4px;
}

.catMeta span {
  color: #726a5a;

  font-size: 13px;
}

.catMeta strong {
  font-size: 16px;
}

.catPublicCard > p {
  margin: 0;

  color: #61594c;

  line-height: 1.55;
}

.requirementsGrid {
  display: grid;

  grid-template-columns:
    repeat(2,minmax(0,1fr));

  gap: 20px;
}

.requirementsGrid .card {
  height: 100%;
}

.requirementsGrid h2 {
  margin: 8px 0 20px;

  font-size: 24px;
}

.requirement {
  display: grid;

  grid-template-columns: 20px 1fr;

  gap: 10px;

  padding: 7px 0;

  align-items: start;
}

.requirement > span {
  color: var(--green);

  font-weight: 900;
}

.requirement p {
  margin: 0;

  color: #4c586a;

  line-height: 1.5;
}

/* =========================================================
   CHOICES
========================================================= */

.choiceGrid {
  display: grid;

  grid-template-columns:
    repeat(2,minmax(0,1fr));

  gap: 20px;

  margin-bottom: 25px;
}

.bigChoice {
  min-height: 220px;

  display: flex;

  flex-direction: column;

  justify-content: center;

  align-items: flex-start;

  padding: 30px;

  background: white;

  border: 2px solid transparent;

  border-radius: 18px;

  box-shadow: var(--shadow);

  cursor: pointer;

  text-align: left;
}

.bigChoice:hover {
  border-color: #d2bd8b;
}

.bigChoice.chosen {
  border-color: var(--gold);

  background: #fffdf8;
}

.choiceIcon {
  min-width: 43px;

  display: inline-grid;
  place-items: center;

  padding: 8px 9px;

  background: #f3efe5;

  color: #76591f;

  border-radius: 9px;

  font-size: 13px;

  font-weight: 900;
}

.bigChoice h2 {
  margin: 15px 0 7px;

  font-size: 25px;
}

.bigChoice p {
  max-width: 480px;

  margin: 0;

  color: var(--muted);

  line-height: 1.55;
}

/* =========================================================
   UPLOADS
========================================================= */

.upload {
  position: relative;

  width: 100%;

  display: grid;

  grid-template-columns:
    43px 1fr auto;

  gap: 14px;

  align-items: center;

  margin-bottom: 13px;

  padding: 16px;

  border: 1px dashed #bac4d0;

  border-radius: 12px;

  cursor: pointer;
}

.upload:hover {
  border-color: var(--gold);

  background: #fffdf8;
}

.uploadIcon {
  width: 42px;
  height: 42px;

  display: grid;
  place-items: center;

  background: #f3efe6;

  color: var(--gold);

  border-radius: 50%;

  font-size: 19px;

  font-weight: 900;
}

.uploadInfo {
  min-width: 0;

  display: flex;

  flex-direction: column;

  gap: 4px;
}

.uploadInfo strong {
  color: var(--text);
}

.uploadInfo span {
  overflow: hidden;

  text-overflow: ellipsis;

  color: var(--muted);

  white-space: nowrap;

  font-size: 13px;
}

.uploadAction {
  padding: 8px 11px;

  border: 1px solid #ccd3dc;

  border-radius: 8px;

  background: white;

  font-size: 13px;

  font-weight: 750;
}

.upload input {
  position: absolute;

  inset: 0;

  opacity: 0;

  cursor: pointer;
}

/* =========================================================
   CHECKS / NOTICES
========================================================= */

.check {
  display: flex;

  gap: 12px;

  align-items: flex-start;

  padding: 14px 0;

  border-bottom: 1px solid #edf0f3;

  line-height: 1.5;
}

.check input {
  width: 18px;
  height: 18px;

  flex-shrink: 0;

  margin-top: 2px;
}

.notice,
.importantNotice,
.smallNotice,
.demoNotice {
  margin: 20px 0;

  padding: 15px 17px;

  border-radius: 10px;

  line-height: 1.55;
}

.notice {
  background: #f1f3f6;

  color: #556174;
}

.importantNotice {
  background: #fff5dd;

  color: #70551d;
}

.smallNotice {
  background: #f2efe7;

  color: #5d4c2b;
}

.demoNotice {
  background: #edf4fc;

  color: #315d8d;
}

/* =========================================================
   SUMMARY
========================================================= */

.summaryGrid {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 18px;

  margin-bottom: 22px;
}

.summaryCard {
  min-height: 130px;

  display: flex;

  flex-direction: column;

  justify-content: center;

  align-items: flex-start;

  padding: 24px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 15px;

  box-shadow:
    0 6px 20px rgba(15,23,42,.03);
}

.summaryCard span,
.summaryLabel {
  color: var(--muted);

  margin-bottom: 9px;

  font-size: 14px;
}

.summaryCard strong {
  color: var(--text);

  font-size: 20px;

  line-height: 1.35;
}

.summaryRow {
  display: flex;

  justify-content: space-between;

  gap: 30px;

  padding: 14px 0;

  border-bottom: 1px solid #edf0f3;
}

/* =========================================================
   STATUS
========================================================= */

.statusRow {
  display: flex;

  justify-content: space-between;

  align-items: center;
}

.statusRow h2 {
  margin: 5px 0 0;
}

.yellowStatus {
  display: inline-block;

  background: #fff0c1;

  color: #775a11;

  padding: 8px 11px;

  border-radius: 8px;

  font-weight: 850;
}

.statusCard {
  display: grid;

  grid-template-columns: 75px 1fr;

  gap: 25px;

  align-items: start;

  max-width: 860px;

  margin-bottom: 25px;

  padding: 30px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 18px;

  box-shadow: var(--shadow);
}

.statusCard h2 {
  margin: 7px 0 10px;

  font-size: 29px;
}

.statusCard p:not(.cardEyebrow) {
  max-width: 650px;

  margin: 0 0 18px;

  color: var(--muted);

  line-height: 1.6;
}

.statusIcon,
.successIcon {
  width: 65px;
  height: 65px;

  display: grid;
  place-items: center;

  background: var(--navy);

  color: white;

  border-radius: 15px;

  font-size: 18px;

  font-weight: 900;
}

.successIcon {
  background: var(--green);

  font-size: 27px;
}

/* =========================================================
   OFFER
========================================================= */

.offerHero {
  margin-bottom: 18px;

  padding: 28px;

  background:
    linear-gradient(
      135deg,
      var(--navy),
      var(--navy2)
    );

  border-radius: 17px;

  color: white;
}

.offerHero h2 {
  margin: 7px 0 0;

  color: white;

  font-size: 43px;
}

.offerGrid {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 14px;
}

.offerData {
  min-height: 108px;

  display: flex;

  flex-direction: column;

  justify-content: center;

  align-items: flex-start;

  padding: 19px;

  background: white;

  border: 1px solid var(--border);

  border-radius: 13px;
}

.offerData span {
  color: var(--muted);

  margin-bottom: 7px;

  font-size: 13px;
}

.offerData strong {
  font-size: 18px;
}

.catDisclosure {
  margin-top: 20px;

  padding: 19px;

  background: #f4efe4;

  border-left: 4px solid var(--gold);

  border-radius: 12px;
}

.catDisclosure strong {
  font-size: 20px;
}

.catDisclosure p {
  margin: 7px 0 0;

  color: #615b50;

  line-height: 1.5;
}

.warningBox {
  margin-top: 17px;

  padding: 19px;

  background: #fff7e5;

  border-radius: 12px;
}

.warningBox p {
  color: #67582f;

  line-height: 1.5;
}

/* =========================================================
   DOCUMENTS / PORTAL
========================================================= */

.document {
  display: flex;

  align-items: center;

  justify-content: space-between;

  gap: 20px;

  padding: 15px 0;

  border-bottom: 1px solid #edf0f3;
}

.document > div {
  display: flex;

  flex-direction: column;

  gap: 4px;
}

.document span {
  color: var(--muted);

  font-size: 13px;
}

.document button {
  border: 0;

  background: transparent;

  color: var(--gold);

  font-weight: 850;

  cursor: pointer;
}

.portalOptions {
  display: grid;

  grid-template-columns:
    repeat(3,minmax(0,1fr));

  gap: 13px;
}

.portalOptions button {
  min-height: 80px;

  border: 1px solid var(--border);

  background: white;

  border-radius: 13px;

  color: var(--text);

  cursor: pointer;

  font-weight: 750;

  text-align: left;

  padding: 18px;
}

/* =========================================================
   LEGAL
========================================================= */

.legalText {
  max-width: 1000px;

  color: #4d596b;

  line-height: 1.7;
}

.legalActions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;

  gap: 10px;

  margin-top: 20px;
}

.legalActionPrimary,
.legalActionSecondary {
  min-height: 43px;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  padding: 10px 17px;

  border-radius: 9px;

  font-size: 13px;
  font-weight: 850;

  line-height: 1;

  text-decoration: none;

  transition:
    transform .18s ease,
    background .18s ease,
    border-color .18s ease,
    box-shadow .18s ease;
}

.legalActionPrimary {
  background: var(--navy);

  color: white;

  border: 1px solid var(--navy);
}

.legalActionPrimary:hover {
  background: #202b3e;

  transform: translateY(-1px);

  box-shadow:
    0 6px 16px rgba(17,26,42,.12);
}

.legalActionSecondary {
  background: white;

  color: var(--navy);

  border: 1px solid #cbd3dd;
}

.legalActionSecondary:hover {
  border-color: var(--gold);

  color: #76591f;

  transform: translateY(-1px);
}

.buroLogoMock {
  display: inline-block;

  margin-bottom: 18px;

  padding: 15px 18px;

  background: var(--navy);

  color: white;

  border-radius: 10px;

  font-size: 13px;

  font-weight: 900;

  letter-spacing: .06em;
}

/* =========================================================
   FOOTER
========================================================= */

.legalFooter {
  background: var(--navy);

  color: white;

  padding: 38px 28px;
}

.footerContent {
  width: min(1240px,100%);

  display: grid;

  grid-template-columns:
    170px
    minmax(0,1fr)
    260px;

  gap: 35px;

  align-items: start;

  margin: 0 auto;
}

.footerBrand {
  display: flex;

  flex-direction: column;

  gap: 10px;

  align-items: flex-start;
}

.footerBrand img {
  width: 95px;

  background: white;

  border-radius: 8px;
}

.footerLegal {
  max-width: 720px;

  color: #d3d8e1;

  font-size: 12px;

  line-height: 1.65;
}

.footerLegal p {
  margin: 0 0 10px;
}

.footerLinks {
  display: flex;

  flex-direction: column;

  align-items: flex-start;

  gap: 7px;
}

.footerLinks button {
  border: 0;

  background: transparent;

  color: white;

  padding: 3px 0;

  cursor: pointer;

  font-weight: 700;

  text-align: left;
}

/* =========================================================
   FOOTER REGULATORIO
========================================================= */

.regulatoryFooter {
  width: 100%;

  margin-top: 24px;
  padding-top: 18px;

  border-top: 1px solid rgba(255, 255, 255, 0.1);

  display: flex;
  flex-direction: column;
  align-items: center;

  gap: 12px;
}

.regulatoryFooterTitle {
  margin: 0;

  color: rgba(255, 255, 255, 0.7);

  font-size: 11px;
  font-weight: 700;

  line-height: 1.3;

  text-align: center;
}

.regulatoryLogos {
  display: flex;

  align-items: center;
  justify-content: center;

  gap: 14px;

  flex-wrap: wrap;
}

.regulatoryLogoLink {
  width: 92px;
  height: 44px;

  flex: 0 0 92px;

  display: flex;

  align-items: center;
  justify-content: center;

  padding: 4px;

  overflow: hidden;

  background: #ffffff;

  border-radius: 6px;

  text-decoration: none;

  box-shadow:
    0 2px 8px rgba(0, 0, 0, 0.08);
}

.regulatoryLogo {
  display: block;

  object-fit: contain;
  object-position: center;
}

.regulatoryLogoCondusef {
  width: 72px;
  height: 30px;

  max-width: 72px;
  max-height: 30px;
}

.regulatoryLogoCnbv {
  width: 70px;
  height: 29px;

  max-width: 70px;
  max-height: 29px;
}

.regulatoryLogoLink:hover {
  transform: translateY(-1px);

  opacity: 0.92;
}


/* =========================================================
   PEP + ESTADO DOCUMENTAL
========================================================= */

.pepExplanation {
  margin-bottom: 24px;
  padding: 22px;
  background: #f4f6f8;
  border: 1px solid #e0e5eb;
  border-radius: 13px;
}

.pepExplanation h3 {
  margin: 7px 0 10px;
  font-size: 23px;
}

.pepExplanation p {
  max-width: 900px;
  margin: 8px 0;
  color: var(--muted);
  line-height: 1.6;
}

.pepLabel {
  color: var(--gold);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: .12em;
}

.pepChoice {
  min-height: 175px;
}

.pepDetails {
  margin: 5px 0 20px;
  padding: 22px;
  background: #fafafa;
  border: 1px solid var(--border);
  border-radius: 13px;
}

.field textarea {
  width: 100%;
  min-height: 105px;
  padding: 13px 15px;
  border: 1px solid #d1d8e2;
  border-radius: 10px;
  background: white;
  color: var(--text);
  font-size: 16px;
  resize: vertical;
  outline: none;
}

.field textarea:focus {
  border-color: var(--gold);
  box-shadow: 0 0 0 3px rgba(156,116,39,.09);
}

.uploadWrapper {
  margin-bottom: 13px;
}

.uploadWrapper .upload {
  margin-bottom: 0;
}

.uploadRejected {
  border-color: #d58a8a;
  background: #fffafa;
}

.uploadApproved {
  border-color: #add7c2;
  background: #fbfffd;
}

.uploadButtons {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

.viewDocumentButton {
  border: 1px solid #c8d0db;
  background: white;
  color: var(--navy);
  padding: 8px 11px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}

.viewDocumentButton:hover:not(:disabled) {
  border-color: var(--gold);
  color: #76591f;
}

.uploadActionLabel {
  position: relative;
  overflow: hidden;
  cursor: pointer;
}

.uploadActionLabel input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.documentStatus {
  display: inline-block;
  width: fit-content;
  margin-top: 3px;
  padding: 4px 7px;
  border-radius: 6px;
  font-size: 11px !important;
  font-weight: 850;
}

.documentPending {
  background: #fff4d6;
  color: #765b18 !important;
}

.documentApproved {
  background: #e8f5ee;
  color: #1c7554 !important;
}

.documentRejected {
  background: #fdecec;
  color: #923535 !important;
}

.documentUploading {
  background: #edf4fc;
  color: #315d8d !important;
}

.documentObservation {
  margin-top: 7px;
  padding: 10px 12px;
  background: #fdecec;
  color: #8f3434;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.45;
}

.uploadButtons {
  min-width: 210px;
}

.creditIdentityCard {
  margin-bottom: 22px;
  overflow: hidden;

  background:
    linear-gradient(
      135deg,
      var(--navy),
      var(--navy2)
    );

  color: white;

  border-radius: 18px;

  box-shadow:
    0 12px 32px rgba(17,26,42,.12);
}

.creditIdentityTop {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;

  gap: 30px;

  padding: 28px 30px 24px;
}

.creditIdentityEyebrow {
  display: block;

  margin-bottom: 8px;

  color: #d5b66d;

  font-size: 11px;
  font-weight: 900;

  letter-spacing: .14em;
}

.creditIdentityTop h2 {
  margin: 0 0 6px;

  color: white;

  font-size: 28px;
}

.creditIdentityTop p {
  margin: 0;

  color: #cbd3df;

  font-size: 14px;
}

.creditStatusBadge {
  display: inline-flex;

  padding: 8px 12px;

  background:
    rgba(255,255,255,.1);

  border:
    1px solid rgba(255,255,255,.15);

  border-radius: 20px;

  color: white;

  font-size: 12px;
  font-weight: 850;

  white-space: nowrap;
}

.creditIdentityData {
  display: grid;

  grid-template-columns:
    repeat(4, minmax(0,1fr));

  border-top:
    1px solid rgba(255,255,255,.1);
}

.creditIdentityData > div {
  display: flex;
  flex-direction: column;

  gap: 5px;

  padding: 20px 30px;

  border-right:
    1px solid rgba(255,255,255,.1);
}

.creditIdentityData > div:last-child {
  border-right: 0;
}

.creditIdentityData span {
  color: #aeb8c8;

  font-size: 12px;
}

.creditIdentityData strong {
  color: white;

  font-size: 17px;
}

.creditInstitution {
  padding: 13px 30px;

  background:
    rgba(255,255,255,.045);

  color: #aeb8c8;

  font-size: 11px;
}

.creditInstitution strong {
  color: #d8dee8;
}


/* =========================================
   MI CREDITO - VISTA EJECUTIVA
========================================= */


.creditCompactPage .page {
  padding-top: 0 !important;
}

.creditCompactPage {
  margin-top: -55px;
}

.creditCompactPage .pageTitle {
  margin-bottom: 8px !important;
}

.creditCompactPage .pageTitle h1 {
  font-size: 28px !important;
  line-height: 1.2;
  font-weight: 750;
  margin: 0 0 4px;
}

.creditIdentityCompact {
  margin-bottom: 12px;
  border-radius: 14px;
}

.creditIdentityCompact .creditIdentityTop {
  padding: 17px 22px 13px;
  gap: 12px;
  align-items: center;
}

.creditIdentityCompact .creditIdentityEyebrow {
  font-size: 9px;
  margin-bottom: 5px;
}

.creditIdentityCompact .creditIdentityTop h2 {
  font-size: 22px;
  margin: 0;
}

.creditIdentityCompact .creditStatusBadge {
  font-size: 10px;
  padding: 6px 10px;
}

.creditExecutiveGrid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  border-top: 1px solid rgba(255,255,255,.12);
}

.creditExecutiveGrid > div {
  grid-column: span 2;
  min-width: 0;
  padding: 13px 20px;
  border-right: 1px solid rgba(255,255,255,.1);
  border-bottom: 1px solid rgba(255,255,255,.08);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.creditExecutiveGrid > div:nth-child(-n+2) {
  grid-column: span 3;
}

.creditExecutiveGrid > div:last-child {
  border-right: 0;
}

.creditExecutiveGrid span {
  font-size: 11px;
  color: #b6c2d3;
}

.creditExecutiveGrid strong {
  color: white;
  font-size: 14px;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.creditExecutiveMain strong {
  font-size: clamp(19px, 2.3vw, 25px);
}

.creditExecutiveFooter {
  padding: 10px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  background: rgba(255,255,255,.045);
}

.creditExecutiveFooter > span {
  font-size: 10px;
  color: #c1cad7;
}

.creditExecutiveActions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}

.creditExecutiveActions button {
  border: 0;
  background: transparent;
  padding: 4px 0;
  color: #e1bd70;
  font-size: 11px;
  font-weight: 750;
  cursor: pointer;
}

.creditExecutiveActions button:hover {
  color: #fff;
}

.creditCompactPage .creditDocumentsBar {
  margin-top: 10px;
  margin-bottom: 12px;
}

.creditCompactPage .creditDocumentsButton {
  padding: 12px 16px;
}

.creditCompactPage #detalle-financiero {
  margin-top: 12px !important;
  scroll-margin-top: 20px;
}

@media (max-width: 600px) {
  .creditCompactPage .page {
    padding-top: 10px;
  }

  
.creditCompactPage {
  margin-top: -20px;
}

.creditCompactPage .page {
  padding-top: 0 !important;
}

  .creditCompactPage .pageTitle {
    margin-bottom: 12px;
  }

.creditCompactPage .pageTitle h1 {
  font-size: 22px !important;
  line-height: 1.2;
}

  .creditIdentityCompact .creditIdentityTop {
    padding: 14px;
  }

  .creditIdentityCompact .creditIdentityTop h2 {
    font-size: 19px;
  }

  .creditExecutiveGrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .creditExecutiveGrid > div,
  .creditExecutiveGrid > div:nth-child(-n+2) {
    grid-column: span 1;
    padding: 12px;
  }

  .creditExecutiveGrid > div:nth-child(2n) {
    border-right: 0;
  }

  .creditExecutiveGrid > div:last-child {
    grid-column: span 2;
  }

  .creditExecutiveGrid strong {
    font-size: 12px;
  }

  .creditExecutiveMain strong {
    font-size: 19px;
  }

  .creditExecutiveFooter {
    padding: 10px 14px;
  }

  .creditExecutiveActions {
    width: 100%;
    justify-content: space-between;
  }

  .creditCompactPage #detalle-financiero {
    padding: 14px;
  }
}

/* =========================================================
   ACCIONES DEL CRÉDITO
========================================================= */

.creditIdentityAction {
  cursor: pointer;

  transition:
    background .18s ease,
    transform .18s ease;
}

.creditIdentityAction:hover {
  background: rgba(255,255,255,.07);
}

.creditIdentityAction strong {
  color: #d5b66d;
}

.creditIdentityAction:hover strong {
  color: #ead18f;
}

/* =========================================================
   DOCUMENTOS DEL CRÉDITO
========================================================= */

.creditDocumentsBar {
  margin-top: 18px;
  margin-bottom: 22px;
}

.creditDocumentsButton {
  width: 100%;

  display: flex;
  align-items: center;
  justify-content: space-between;

  gap: 20px;

  padding: 17px 20px;

  background: white;

  border: 1px solid var(--border);
  border-radius: 13px;

  color: var(--navy);

  font-size: 14px;
  font-weight: 800;

  text-align: left;

  cursor: pointer;

  box-shadow:
    0 5px 18px rgba(15,23,42,.025);
}

.creditDocumentsButton:hover {
  background: #fafbfc;
  border-color: #cbd3dd;
}

.creditDocumentsButton span:last-child {
  color: var(--gold);
  font-size: 13px;
}

.creditDocumentList {
  display: flex;
  flex-direction: column;

  margin-top: 4px;
}

.creditDocumentList button {
  width: 100%;

  display: flex;
  align-items: center;
  justify-content: space-between;

  gap: 25px;

  padding: 18px 4px;

  background: transparent;

  border: 0;
  border-bottom: 1px solid var(--border);

  color: var(--text);

  text-align: left;

  cursor: pointer;
}

.creditDocumentList button:last-child {
  border-bottom: 0;
}

.creditDocumentList button:hover {
  background: #fafbfc;
}

.creditDocumentList button > div {
  display: flex;
  flex-direction: column;

  gap: 5px;
}

.creditDocumentList button > div > strong {
  color: var(--text);

  font-size: 14px;
}

.creditDocumentList button span {
  color: var(--muted);

  font-size: 12px;
}

.creditDocumentList button > strong {
  color: var(--gold);

  font-size: 12px;

  white-space: nowrap;
}

/* =========================================================
   MIS CRÉDITOS
========================================================= */

.myCreditsGrid {
  display: grid;
  grid-template-columns:
    repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.myCreditCard {
  width: 100%;
  overflow: hidden;
  padding: 0;

  background: white;
  border: 1px solid var(--border);
  border-radius: 18px;

  color: var(--text);
  text-align: left;

  cursor: pointer;

  box-shadow:
    0 8px 26px rgba(15,23,42,.05);
}

.myCreditCard:hover {
  border-color: #cbd3dd;

  box-shadow:
    0 14px 34px rgba(15,23,42,.08);
}

.myCreditCardHeader {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;

  gap: 20px;
  padding: 24px;

  background:
    linear-gradient(
      135deg,
      var(--navy),
      var(--navy2)
    );

  color: white;
}

.myCreditCardHeader h2 {
  margin: 7px 0 0;
  color: white;
  font-size: 23px;
}

.myCreditEyebrow {
  color: #d5b66d;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: .13em;
}

.myCreditBadge {
  padding: 7px 11px;

  background:
    rgba(255,255,255,.1);

  border:
    1px solid rgba(255,255,255,.15);

  border-radius: 999px;

  color: white;

  font-size: 11px;
  font-weight: 800;

  white-space: nowrap;
}

.myCreditCardData {
  display: grid;
  grid-template-columns:
    repeat(3, minmax(0,1fr));
}

.myCreditCardData > div {
  display: flex;
  flex-direction: column;

  gap: 7px;
  padding: 22px;

  border-right:
    1px solid var(--border);
}

.myCreditCardData > div:last-child {
  border-right: 0;
}

.myCreditCardData span {
  color: var(--muted);
  font-size: 12px;
}

.myCreditCardData strong {
  color: var(--navy);
  font-size: 16px;
}

.myCreditCardFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;

  gap: 20px;
  padding: 16px 22px;

  background: #fafbfc;

  border-top:
    1px solid var(--border);

  color: var(--muted);
  font-size: 12px;
}

.myCreditCardFooter > strong {
  color: var(--gold);
  white-space: nowrap;
}

/* =========================================================
   MOBILE
========================================================= */


@media (max-width: 820px) {

.myCreditsGrid {
  grid-template-columns: 1fr;
}

.myCreditCardData {
  grid-template-columns: 1fr;
}

.myCreditCardData > div {
  border-right: 0;

  border-bottom:
    1px solid var(--border);
}

.myCreditCardData > div:last-child {
  border-bottom: 0;
}

.myCreditCardHeader {
  padding: 20px;
}

.myCreditCardFooter {
  padding: 15px 20px;
}

.sessionUser {
  width: 100%;

  margin: 4px 0 8px;

  padding: 10px 12px;

  background: #f5f6f8;

  border-radius: 8px;
}

.sessionUser span {
  font-size: 10px;
}

.sessionUser strong {
  font-size: 14px;
}

.creditIdentityTop {
  flex-direction: column;
  gap: 15px;
  padding: 22px;
}

.creditIdentityData {
  grid-template-columns: 1fr 1fr;
}

.creditIdentityData > div {
  padding: 17px 22px;
}

.creditInstitution {
  padding: 13px 22px;
}

.creditDocumentsButton {
  padding: 16px;
}

.creditDocumentList button {
  align-items: flex-start;
}

.creditDocumentList button > strong {
  text-align: right;
}

.creditIdentityAction {
  min-height: 76px;
}

  .header {
    min-height: 66px;

    padding: 8px 14px;
  }

  .logo {
    width: 82px;
  }

  .hamburger {
    display: block;

    border: 0;

    background: var(--navy);

    color: white;

    border-radius: 8px;

    padding: 9px 12px;

    cursor: pointer;

    font-weight: 800;
  }

  .desktopNav {
    display: none;
  }

  .mobileNavOpen {
    position: absolute;

    top: 65px;

    left: 10px;
    right: 10px;

    display: flex;

    flex-direction: column;

    align-items: stretch;

    padding: 13px;

    background: white;

    border: 1px solid var(--border);

    border-radius: 14px;

    box-shadow:
      0 20px 45px rgba(15,23,42,.16);
  }

  .mobileNavOpen .navButton,
  .mobileNavOpen .navCta,
  .mobileNavOpen .logoutButton {
    width: 100%;

    margin: 2px 0;

    text-align: left;
  }

  .legalDropdown {
    width: 100%;
  }

  .legalMenu {
    position: static;

    width: 100%;

    min-width: 0;

    box-shadow: none;

    margin-top: 5px;
  }

  .container {
    width: calc(100% - 26px);

    padding: 30px 0 65px;
  }

  .pageTitle {
    margin-bottom: 25px;
  }

  .pageTitle h1 {
    font-size:
      clamp(
        34px,
        10.5vw,
        43px
      );

    line-height: 1.05;
  }

  .pageTitle p {
    font-size: 16px;
  }

  .hero {
    min-height: auto;

    grid-template-columns: 1fr;

    gap: 30px;
  }

  .hero h1 {
    font-size:
      clamp(
        43px,
        13vw,
        55px
      );

    line-height: 1.01;
  }

  .heroText {
    font-size: 17px;
  }

  .heroCard {
    padding: 22px;
  }

  .desktopTracker {
    display: none;
  }

  .mobileTracker {
    display: block;

    margin: 0 0 28px;
  }

  .mobileTrackerHeader {
    display: flex;

    justify-content: space-between;

    gap: 10px;

    margin-bottom: 9px;
  }

  .mobileTrackerHeader span {
    color: var(--muted);
  }

  .mobileProgress {
    width: 100%;

    height: 7px;

    overflow: hidden;

    background: #dfe3e8;

    border-radius: 20px;

    margin-bottom: 13px;
  }

  .mobileProgressFill {
    height: 100%;

    background: var(--gold);

    border-radius: 20px;
  }

  .mobileStepButtons {
    display: grid;

    grid-template-columns:
      repeat(6,1fr);

    gap: 6px;
  }

  .mobileStepButton {
    width: 100%;

    aspect-ratio: 1;

    max-height: 45px;

    border: 1px solid #d3dae4;

    background: white;

    color: #778397;

    border-radius: 9px;

    font-weight: 800;
  }

  .legalActions {
  flex-direction: column;

  align-items: stretch;
}

.legalActionPrimary,
.legalActionSecondary {
  width: 100%;
}

  .mobileStepCurrent {
    background: var(--navy);

    color: white;

    border-color: var(--navy);
  }

  .mobileStepCompleted {
    background: #e6f4ee;

    color: var(--green);

    border-color: #bddfce;
  }

  .mobileStepButton:disabled {
    opacity: .4;
  }

  .grid2,
  .choiceGrid,
  .productDataGrid,
  .requirementsGrid,
  .offerGrid,
  .summaryGrid {
    grid-template-columns: 1fr;
  }

  .card {
    padding: 21px;
  }

  .formCard {
    max-width: none;
  }

  .simpleFlowCard {
    grid-template-columns:
      45px 1fr;

    gap: 10px 15px;

    align-items: start;

    padding: 17px;
  }

  .simpleFlowCard h3 {
    align-self: center;

    font-size: 18px;
  }

  .simpleFlowCard p {
    grid-column: 2;

    font-size: 15px;
  }

  .stepCircle {
    width: 42px;
    height: 42px;
  }

  .productHero {
    grid-template-columns: 1fr;

    gap: 26px;

    padding: 24px;
  }

  .productHero h2 {
    font-size: 31px;
  }

  .productHeroAction {
    justify-content: stretch;
  }

  .productHeroAction button {
    max-width: none;
  }

  .catPublicCard {
    grid-template-columns: 1fr;

    gap: 15px;

    padding: 20px;
  }

  .navigation,
  .buttonRow {
    flex-direction: column;
  }

  .navigation {
    flex-direction: column-reverse;
  }

  .navigation button,
  .buttonRow button,
  .formAction button,
  .bottomAction button {
    width: 100%;
  }

  .upload {
    grid-template-columns:
      42px 1fr;
  }

  .uploadAction {
    display: none;
  }

  .uploadButtons {
    grid-column: 1 / -1;
    width: 100%;
    min-width: 0;
    justify-content: flex-start;
  }

  .viewDocumentButton,
  .uploadButtons .uploadActionLabel {
    display: inline-flex;
  }

  .statusCard {
    grid-template-columns: 1fr;

    gap: 18px;

    padding: 21px;
  }

  .summaryCard {
    min-height: 105px;
  }

  .summaryRow {
    flex-direction: column;

    gap: 4px;
  }

  .portalOptions {
    grid-template-columns:
      1fr 1fr;
  }

  .footerContent {
    grid-template-columns: 1fr;

    gap: 25px;
  }

  .footerLegal {
    max-width: none;
  }

  .regulatoryFooter {
  margin-top: 18px;
  padding-top: 15px;

  gap: 9px;
}

.regulatoryFooterTitle {
  font-size: 10px;
}

.regulatoryLogos {
  gap: 9px;
}

.regulatoryLogoLink {
  width: 82px;
  height: 40px;

  flex-basis: 82px;
}

.regulatoryLogoCondusef {
  width: 64px;
  height: 26px;

  max-width: 64px;
  max-height: 26px;
}

.regulatoryLogoCnbv {
  width: 62px;
  height: 25px;

  max-width: 62px;
  max-height: 25px;
}

  .loginPrompt {
    flex-direction: column;

    align-items: flex-start;
  }
}

@media (max-width: 440px) {

  .optionRow {
    display: grid;

    grid-template-columns:
      1fr 1fr;
  }

  .optionButton {
    width: 100%;
  }

  .portalOptions {
    grid-template-columns: 1fr;
  }
}
`;
