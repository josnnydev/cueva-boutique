import { z } from "zod";
import { normalizarTelefono } from "./puntos-calc";

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(value: string): string {
  const slug = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return slug || "producto";
}

export const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(200),
  // Campo trampa: debe llegar vacío. Si trae algo, es un bot.
  website: z.string().max(200).optional(),
  // Token de Cloudflare Turnstile (opcional si el captcha está desactivado).
  turnstileToken: z.string().max(2048).optional()
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(6).max(200),
  newPassword: z.string().min(8).max(200)
});

const colorListSchema = z
  .array(z.string().trim().min(1).max(30))
  .max(12)
  .default([])
  .transform((colors) => {
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const color of colors) {
      const key = color.toLocaleLowerCase("es");
      if (seen.has(key)) continue;
      seen.add(key);
      clean.push(color);
    }
    return clean;
  });

export const productBaseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(80).optional().nullable(),
  shortDescription: z.string().trim().max(300).optional().nullable(),
  description: z.string().trim().max(5000).optional().nullable(),
  price: z.coerce.number().min(0).max(1000000),
  compareAtPrice: z.coerce.number().min(0).max(1000000).optional().nullable(),
  categoryId: z.string().uuid(),
  badge: z.string().trim().max(40).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  isActive: z.boolean().default(true),
  offerEligible: z.boolean().default(true),
  baseDiscount: z.coerce.number().int().min(0).max(90).default(0),
  sortOrder: z.coerce.number().int().min(-9999).max(9999).default(0),
  stockQuantity: z.coerce.number().int().min(0).max(99999).default(99),
  colors: colorListSchema,
  microphoneOption: z.boolean().default(false),
  seoTitle: z.string().trim().max(70).optional().nullable(),
  seoDescription: z.string().trim().max(160).optional().nullable()
});

export const productSchema = productBaseSchema.refine(
  (value) => value.compareAtPrice == null || value.compareAtPrice > value.price,
  {
    message: "El precio anterior debe ser mayor que el precio actual.",
    path: ["compareAtPrice"]
  }
);

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z.string().trim().max(60).optional().nullable(),
  description: z.string().trim().max(300).optional().nullable(),
  sortOrder: z.coerce.number().int().min(-9999).max(9999).default(0),
  isActive: z.boolean().default(true)
});

export const imageSignSchema = z.object({
  contentType: z.enum(["image/webp", "image/jpeg", "image/png"]),
  bytes: z.coerce.number().int().positive().max(5 * 1024 * 1024),
  kind: z.enum(["full", "thumb"]).default("full")
});

// Rutas que genera la API: products/<slug>/<uuid>-<full|thumb>.<ext>
// Se valida el patrón para que un cliente no pueda registrar una ruta arbitraria.
const STORAGE_PATH_RE =
  /^products\/[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(?:full|thumb)\.(?:webp|jpg|png)$/;

export const imageRegisterSchema = z.object({
  path: z
    .string()
    .min(3)
    .max(300)
    .regex(STORAGE_PATH_RE, "La ruta de la imagen no es válida."),
  thumbPath: z
    .string()
    .min(3)
    .max(300)
    .regex(STORAGE_PATH_RE, "La ruta de la miniatura no es válida.")
    .optional()
    .nullable(),
  alt: z.string().trim().max(160).optional().nullable(),
  width: z.coerce.number().int().positive().max(8000).optional().nullable(),
  height: z.coerce.number().int().positive().max(8000).optional().nullable(),
  bytes: z.coerce.number().int().positive().max(5 * 1024 * 1024).optional().nullable(),
  isPrimary: z.boolean().default(false)
});

export const imageOrderSchema = z.object({
  imageIds: z.array(z.string().uuid()).min(1).max(8)
});

export const visitSchema = z.object({
  pagina: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((value) => value.startsWith("/"), "La página debe empezar por /."),
  referrer: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value || /^https?:\/\//i.test(value), "Referente no válido.")
    .optional()
    .nullable(),
  sessionId: z
    .string()
    .trim()
    .min(8)
    .max(100)
    .regex(/^[A-Za-z0-9._-]+$/, "Identificador de sesión no válido."),
  // Campo trampa del formulario; en la tienda siempre va vacío.
  website: z.string().max(200).optional()
});

export const releaseSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Usa el formato 1.2.0"),
  notes: z.string().trim().max(500).optional().nullable()
});

export const settingsSchema = z.object({
  store: z
    .object({
      name: z.string().trim().min(2).max(80),
      whatsapp: z.string().trim().max(20),
      generalLink: z.string().trim().max(300),
      instagramHandle: z.string().trim().max(80),
      instagramUrl: z.string().trim().max(300),
      locale: z.string().trim().max(20),
      currency: z.string().trim().max(10),
      currencySymbol: z.string().trim().max(5)
    })
    .partial()
    .optional(),
  dailyOffers: z
    .object({
      enabled: z.boolean(),
      count: z.coerce.number().int().min(1).max(12),
      step: z.coerce.number().int().min(0).max(50),
      highDiscount: z.coerce.number().int().min(0).max(90),
      highCount: z.coerce.number().int().min(0).max(12),
      lowDiscount: z.coerce.number().int().min(0).max(90),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      seed: z.coerce.number().int().min(1).max(999999)
    })
    .partial()
    .superRefine((value, ctx) => {
      if (
        value.count !== undefined &&
        value.highCount !== undefined &&
        value.highCount > value.count
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["highCount"],
          message: "La cantidad con descuento alto no puede superar los productos por día."
        });
      }
      if (
        value.highDiscount !== undefined &&
        value.lowDiscount !== undefined &&
        value.highDiscount < value.lowDiscount
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["highDiscount"],
          message: "El descuento alto no puede ser menor que el descuento bajo."
        });
      }
    })
    .optional(),
  site: z
    .object({
      version: z.string().regex(/^\d+\.\d+\.\d+$/),
      updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    })
    .partial()
    .optional(),
  shipping: z
    .object({
      zones: z
        .array(
          z.object({
            name: z.string().trim().min(2).max(60),
            cost: z.number().min(0).max(100000).nullable(),
            time: z.string().trim().max(80)
          })
        )
        .min(1)
        .max(6)
    })
    .optional(),
  warranty: z
    .object({
      claimHours: z.coerce.number().int().min(1).max(720)
    })
    .optional(),
  testimonials: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(60),
        product: z.string().trim().min(2).max(80),
        text: z.string().trim().min(5).max(240)
      })
    )
    .max(6)
    .optional()
});

// ----------------------------------------------------------------------------
// Puntos Cueva
// ----------------------------------------------------------------------------
export const telefonoPuntosSchema = z
  .string()
  .trim()
  .min(7, "Escribe tu teléfono de WhatsApp.")
  .max(20, "El teléfono es demasiado largo.")
  .transform((value, ctx) => {
    const telefono = normalizarTelefono(value);
    if (!telefono) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Usa un teléfono de 10 dígitos (809, 829 o 849)."
      });
      return z.NEVER;
    }
    return telefono;
  });

export const pedidoPuntosSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe tu nombre.").max(80),
  telefono: telefonoPuntosSchema,
  items: z
    .array(
      z.object({
        // El carrito histórico usa el ancla `product-<slug>`; la API también
        // admite el UUID del catálogo y lo resuelve contra los precios actuales.
        id: z.string().trim().min(1).max(120),
        quantity: z.coerce.number().int().min(1).max(99),
        color: z.string().trim().max(30).optional().nullable(),
        microphone: z.boolean().optional().nullable()
      })
    )
    .min(1, "El carrito está vacío.")
    .max(50),
  usarPuntos: z.boolean().optional().default(false)
});

export const ajustePuntosSchema = z.object({
  telefono: telefonoPuntosSchema,
  nombre: z.string().trim().max(80).optional().default(""),
  puntos: z.coerce
    .number()
    .int()
    .min(-100000)
    .max(100000)
    .refine((value) => value !== 0, "El ajuste no puede ser 0."),
  nota: z
    .string()
    .trim()
    .min(3, "Escribe una nota para el ajuste.")
    .max(300)
});

export const pedidoEstadoSchema = z.object({
  estado: z.enum(["entregado", "cancelado"])
});
