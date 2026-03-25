<script setup lang="ts">
import { computed, ref } from "vue";

type Status = "idle" | "loading" | "pending" | "done" | "error";

type CrawlResult = {
  url: string;
  image: string;
  description: string;
  tookMs?: number | null;
};

const url = ref("");
const status = ref<Status>("idle");
const errorMessage = ref("");
const result = ref<CrawlResult | null>(null);

const validationMessage = computed(() => {
  if (!url.value.trim()) return "";
  try {
    const parsed = new URL(url.value.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "Usa un URL http o https";
    }
    return "";
  } catch {
    return "URL non valida";
  }
});

const canSubmit = computed(() => !validationMessage.value && url.value.trim().length > 0 && status.value !== "loading" && status.value !== "pending");

const statusLabel = computed(() => {
  switch (status.value) {
    case "loading":
      return "Avvio";
    case "pending":
      return "In coda";
    case "done":
      return "Completato";
    case "error":
      return "Errore";
    default:
      return "In attesa";
  }
});

const statusHint = computed(() => {
  if (status.value === "loading") return "Stiamo creando il job...";
  if (status.value === "pending") return "Il crawler sta lavorando sulla pagina.";
  if (status.value === "done") return "Ecco la descrizione UI/UX.";
  if (status.value === "error") return "Qualcosa non ha funzionato.";
  return "Pronto quando vuoi.";
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function poll(uid: string) {
  let delayMs = 2000;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 30000) {
    const res = await fetch(`/crawl/${uid}`);
    const data = await res.json();
    if (data.status && data.status !== "pending") {
      return data;
    }
    await sleep(delayMs);
    delayMs = Math.min(Math.floor(delayMs * 1.6), 8000);
  }
  throw new Error("Timeout durante la scansione");
}

async function startCrawl() {
  if (!canSubmit.value) return;
  errorMessage.value = "";
  result.value = null;
  status.value = "loading";

  try {
    const res = await fetch("/crawl", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.value.trim() })
    });
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data?.error || "Errore nel request");
    }

    status.value = "pending";
    const final = await poll(data.uid);

    if (final.status === "done") {
      result.value = final.result;
      status.value = "done";
    } else {
      status.value = "error";
      errorMessage.value = final.errorMessage || "Errore sconosciuto";
    }
  } catch (err) {
    status.value = "error";
    errorMessage.value = err instanceof Error ? err.message : "Errore sconosciuto";
  }
}

function reset() {
  status.value = "idle";
  errorMessage.value = "";
  result.value = null;
}
</script>

<template>
  <div class="app-shell">
    <section class="hero">
      <h1>Mini Crawler</h1>
      <p>
        Incolla un URL e ottieni una descrizione dettagliata del design: tipografia, palette,
        layout e componenti UI. Nessun contenuto testuale, solo UX.
      </p>

      <div class="input-card">
        <label for="url-input">URL da analizzare</label>
        <input
          id="url-input"
          type="url"
          v-model="url"
          placeholder="https://example.com"
          autocomplete="off"
        />
        <div class="helper" :class="{ error: !!validationMessage }">
          {{ validationMessage || "Inserisci un URL valido e clicca su Crawl" }}
        </div>
        <div class="actions">
          <button class="primary" :disabled="!canSubmit" @click="startCrawl">Crawl</button>
          <button class="ghost" @click="reset" v-if="status !== 'idle'">Reset</button>
        </div>
      </div>
    </section>

    <section class="status-card">
      <h2>Stato</h2>
      <div class="status-pill">{{ statusLabel }}</div>
      <p class="helper">{{ statusHint }}</p>

      <div v-if="status === 'loading' || status === 'pending'">
        <div class="loader"></div>
      </div>

      <div v-if="status === 'done' && result" class="preview">
        <img :src="result.image" alt="Screenshot" />
        <p class="description">{{ result.description }}</p>
      </div>

      <div v-if="status === 'error'" class="error-box">
        {{ errorMessage }}
      </div>
    </section>
  </div>
</template>
