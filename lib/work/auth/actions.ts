"use server";

import { cookies } from "next/headers";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { pushDeviceCookie, pushEndpoint } from "@/lib/work/web-push";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/work/supabase/server";
import { supabaseConfigured } from "@/lib/work/supabase/env";

export type AuthState = { error: string | null };

export async function signInWithPassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!supabaseConfigured) {
    return {
      error:
        "Supabase aún no está configurado. Añade las claves del proyecto en .env.local.",
    };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const redirectTo = String(formData.get("redirect") ?? "/work");

  if (!email || !password) {
    return { error: "Introduce tu correo y contraseña." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "Credenciales incorrectas o cuenta sin acceso." };
  }

  redirect(redirectTo.startsWith("/work") ? redirectTo : "/work");
}

export async function signOut() {
  if (supabaseConfigured) {
    const supabase = await createClient();
    const cookieStore = await cookies();
    const endpoint = cookieStore.get(pushDeviceCookie)?.value;
    if (adminConfigured && pushEndpoint(endpoint)) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await createAdminClient().from("work_push_subscriptions").delete()
          .eq("endpoint", endpoint).eq("user_id", user.id);
      }
      cookieStore.delete(pushDeviceCookie);
    }
    await supabase.auth.signOut();
  }
  redirect("/work/login");
}
