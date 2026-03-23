import { useState, useRef } from "react";
import axios from "axios";
import { Trash } from "lucide-react";

type RequestState = "idle" | "success" | "error";

type Tentativa = {
  id: string;
  senha: string;
};

const statusToneClasses: Record<RequestState, string> = {
  idle: "bg-[#f5ca7a]/14 text-[#ffd891]",
  success: "bg-[#58d8a4]/16 text-[#9ff0c8]",
  error: "bg-[#ff7171]/16 text-[#ffc0c0]",
};

const inputClassName =
  "h-[54px] rounded-2xl border border-white/14 bg-white/8 px-4 text-[#f4fbfb] outline-none transition-[border-color,transform,background-color] duration-200 placeholder:text-[rgba(236,247,246,0.45)] focus:-translate-y-px focus:border-[#f5ca7a] focus:bg-white/12";

const formatOutput = (payload: unknown) => {
  if (payload === undefined || payload === null) {
    return "";
  }

  if (typeof payload === "string") {
    return payload;
  }

  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
};

// Generator que cria variações da senha adicionando caracteres
function* gerarVariacoes(
  base: string,
  caracteres: string[],
  maxExtras: number,
): Generator<string> {
  function* tentar(atual: string, profundidade: number): Generator<string> {
    for (const char of caracteres) {
      const novaSenha = atual + char;
      yield novaSenha;
      if (profundidade < maxExtras - 1) {
        yield* tentar(novaSenha, profundidade + 1);
      }
    }
  }
  yield* tentar(base, 0);
}

function App() {
  const [user, setUser] = useState("");
  const [senha, setSenha] = useState("");
  const [requestState, setRequestState] = useState<RequestState>("idle");
  const [statusMessage, setStatusMessage] = useState(
    "Preencha os campos e envie a requisicao.",
  );
  const [result, setResult] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tentativas, setTentativas] = useState<Tentativa[]>([]);
  const [maximoExtra, setMaximoExtra] = useState<string | number>(1);
  const [concorrencia, setConcorrencia] = useState<string | number>(1);
  const [totalSenhas, setTotalSenhas] = useState(0);
  const [senhasTentadas, setSenhasTentadas] = useState(0);
  const stopRef = useRef(false);
  const chars = "0123456789_#";
  const caracteres = Array.from(chars);

  function handleDelete(id: string) {
    setTentativas((prev) => prev.filter((tentativa) => tentativa.id !== id));
  }

  function alreadyExists(value: string) {
    return tentativas.some((tentativa) => tentativa.senha === value);
  }

  function handleStop() {
    stopRef.current = true;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    stopRef.current = false;

    if (alreadyExists(senha)) {
      setRequestState("error");
      setStatusMessage("Senha repetida");
      setResult("Senha ja tentada.");
      return;
    }

    setTentativas((prev) => [...prev, { id: crypto.randomUUID(), senha }]);
    setIsSubmitting(true);
    setRequestState("idle");
    setStatusMessage("Enviando para a API...");
    setResult("");
    setTotalSenhas(0);
    setSenhasTentadas(0);
    setTotalSenhas(0);
    setSenhasTentadas(0);

    try {
      // Tenta primeiro com a senha original
      let response = await axios.post("/api/login", { user, senha }, {
        headers: { "Content-Type": "application/json" },
        validateStatus: () => true, // Não lança erro em nenhum status
      });

      // Se falhou (401), tenta variações com pool de concorrência
      if (response.status === 401) {
        const variacoes = gerarVariacoes(senha, caracteres, Number(maximoExtra) || 1);
        const todasSenhas = Array.from(variacoes);
        const conc = Number(concorrencia) || 1;
        let encontrada: { senha: string; response: typeof response } | null = null;

        // Resetar progresso
        setTotalSenhas(todasSenhas.length);
        setSenhasTentadas(0);
        setStatusMessage(`Tentando ${todasSenhas.length} senhas com ${conc} requisições paralelas...`);

        // Pool de concorrência usando worker pattern
        // Cada worker pega a próxima senha do índice compartilhado e processa
        let indiceAtual = 0;

        const worker = async (): Promise<void> => {
          while (!stopRef.current && !encontrada) {
            // Pega o próximo índice atomicamente
            const indice = indiceAtual++;
            if (indice >= todasSenhas.length) break;

            const senhaAtual = todasSenhas[indice];
            setSenhasTentadas(indice + 1);

            try {
              const resp = await axios.post(
                "/api/login",
                { user, senha: senhaAtual },
                {
                  headers: { "Content-Type": "application/json" },
                  validateStatus: () => true,
                },
              );

              if (resp.status === 200 && !encontrada) {
                encontrada = { senha: senhaAtual, response: resp };
                stopRef.current = true;
              }
            } catch {
              // Continua para a próxima senha em caso de erro
            }
          }
        };

        // Cria workers até o limite de concorrência
        const numWorkers = Math.min(conc, todasSenhas.length);
        await Promise.all(Array.from({ length: numWorkers }, () => worker()));

        if (stopRef.current && !encontrada) {
          setStatusMessage("Interrompido pelo usuario");
          setRequestState("error");
        } else if (encontrada) {
          const { senha: senhaEncontrada, response: responseEncontrado } = encontrada;
          setTentativas((prev) => [
            ...prev,
            { id: crypto.randomUUID(), senha: senhaEncontrada },
          ]);
          response = responseEncontrado;
        }
      }

      if (response.status === 200) {
        setRequestState("success");
        setStatusMessage(`Sucesso (${response.status})`);
        setResult(formatOutput(response.data));
      } else {
        setRequestState("error");
        setStatusMessage(`Erro (${response.status})`);
        setResult(
          formatOutput(response.data ?? { message: "Senha não encontrada" }),
        );
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const responseData = error.response?.data ?? {
          message: error.message,
        };

        setRequestState("error");
        setStatusMessage(
          error.response?.status
            ? `Erro (${error.response.status})`
            : "Erro de rede",
        );
        setResult(formatOutput(responseData));
      } else {
        setRequestState("error");
        setStatusMessage("Erro inesperado");
        setResult(
          formatOutput({
            message: "Nao foi possivel concluir a requisicao.",
          }),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f3eee5] px-[18px] py-8 text-[#12212b] antialiased md:px-8 [font-family:'Trebuchet_MS','Segoe_UI',sans-serif]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,207,124,0.42),transparent_28%),radial-gradient(circle_at_top_right,rgba(35,167,170,0.2),transparent_26%),linear-gradient(135deg,#efe5d6_0%,#dce9ea_52%,#f3eee5_100%)]" />

      <section className="relative mx-auto w-full max-w-[920px] overflow-hidden rounded-[24px] border border-white/14 bg-[#0d1f28]/92 p-6 text-[#ecf7f6] shadow-[0_32px_70px_rgba(11,31,40,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] md:rounded-[28px] md:p-9">
        <div className="pointer-events-none absolute -right-24 -top-12 h-64 w-64 rounded-full bg-[#f2b049]/22 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-0 h-72 w-72 rounded-full bg-[#20c7a3]/12 blur-3xl" />

        <div className="relative z-10">
          <p className="mb-2.5 text-[0.78rem] font-bold uppercase tracking-[0.2em] text-[#f5ca7a]">
            Sala do Futuro
          </p>
          <h1 className="mb-3 text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.98] tracking-[-0.04em] text-[#f8fbfb] [font-family:Georgia,'Times_New_Roman',serif]">
            LoginCompletoToken
          </h1>
          <p className="max-w-[620px] text-[rgba(236,247,246,0.8)]">
            Digite usuario e senha para fazer um POST com{" "}
            <code className="rounded bg-white/10 px-2 py-1 text-[#f8fbfb]">
              axios
            </code>{" "}
            e ver a resposta da API no campo abaixo.
          </p>
        </div>

        <form
          className="relative z-10 mt-7 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
          onSubmit={handleSubmit}
        >
          <label className="flex flex-col gap-2">
            <span className="text-[0.9rem] font-bold tracking-[0.01em] text-[#f4fbfb]">
              Usuario
            </span>
            <input
              className={inputClassName}
              type="text"
              name="user"
              value={user}
              onChange={(event) => setUser(event.target.value)}
              placeholder="Digite o usuario"
              autoComplete="username"
              required
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="text-[0.9rem] font-bold tracking-[0.01em] text-[#f4fbfb]">
              Senha
            </span>
            <input
              className={inputClassName}
              type="text"
              name="senha"
              value={senha}
              onChange={(event) => setSenha(event.target.value)}
              placeholder="Digite a senha"
              required
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-[0.9rem] font-bold tracking-[0.01em] text-[#f4fbfb]">
              Maximo extra
            </span>
            <input
              className={inputClassName}
              type="number"
              name="maximoExtra"
              value={maximoExtra}
              onChange={(event) => setMaximoExtra(Number(event.target.value))}
              placeholder="Caracteres extras"
              min="1"
              max="10"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-[0.9rem] font-bold tracking-[0.01em] text-[#f4fbfb]">
              Concorrencia
            </span>
            <input
              className={inputClassName}
              type="number"
              name="concorrencia"
              value={concorrencia}
              onChange={(event) => setConcorrencia(Number(event.target.value))}
              placeholder="Requisicoes paralelas"
              min="1"
              max="100"
            />
          </label>

          <button
            className="h-[54px] min-w-[190px] rounded-2xl bg-[linear-gradient(135deg,#f5ca7a,#f2b049)] px-5 text-[0.98rem] font-bold text-[#08212a] shadow-[0_18px_30px_rgba(242,176,73,0.28)] transition-[transform,box-shadow,opacity] duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_34px_rgba(242,176,73,0.36)] disabled:cursor-wait disabled:opacity-70 md:w-auto"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Enviando..." : "Enviar login"}
          </button>

          {isSubmitting && (
            <button
              type="button"
              onClick={handleStop}
              className="h-[54px] min-w-[100px] rounded-2xl bg-[#ff7171] px-5 text-[0.98rem] font-bold text-white shadow-[0_18px_30px_rgba(255,113,113,0.28)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_34px_rgba(255,113,113,0.36)]"
            >
              Parar
            </button>
          )}
        </form>

        <section className="relative z-10 mt-12 rounded-2xl bg-[#0d1f28]/60 px-4 py-5 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[0.95rem] font-bold tracking-[0.02em] text-[#f5ca7a]">
              Historico de tentativas
            </h2>
            <span className="text-[0.85rem] text-[rgba(236,247,246,0.65)]">
              {tentativas.length} registradas
            </span>
          </div>

          <div className="mt-4 max-h-56 space-y-3 overflow-y-auto pr-1">
            {tentativas.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-[0.92rem] text-[rgba(236,247,246,0.58)]">
                Nenhuma senha enviada ainda.
              </p>
            ) : (
              tentativas.map((tentativa) => (
                <div
                  key={tentativa.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#12313f]/70 px-4 py-3"
                >
                  <span className="truncate text-[0.95rem] text-[#ecf7f6]">
                    {tentativa.senha}
                  </span>

                  <button
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/6 text-[#f7c581] transition-colors hover:bg-white/10 hover:text-[#ffd891]"
                    type="button"
                    onClick={() => handleDelete(tentativa.id)}
                    aria-label={`Excluir tentativa ${tentativa.senha}`}
                  >
                    <Trash className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="relative z-10 mt-[26px] rounded-3xl border border-white/10 bg-white/8 p-[22px]">
          <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-[0.9rem] font-bold tracking-[0.01em] text-[#f4fbfb]">
                Retorno da API
              </p>
              <p className="mt-1.5 text-[0.95rem] text-[rgba(236,247,246,0.62)]">
                A resposta ou erro do endpoint aparece formatado aqui.
              </p>
            </div>

            <div className="flex flex-col items-end gap-1">
              <span
                className={`inline-flex min-h-10 items-center justify-center rounded-full px-3.5 py-2 text-[0.88rem] font-bold whitespace-nowrap ${statusToneClasses[requestState]}`}
              >
                {statusMessage}
              </span>
              {isSubmitting && totalSenhas > 0 && (
                <span className="text-[0.85rem] text-[rgba(236,247,246,0.7)]">
                  {senhasTentadas}/{totalSenhas} tentativas ({totalSenhas - senhasTentadas} restantes)
                </span>
              )}
            </div>
          </div>

          {isSubmitting && totalSenhas > 0 && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-[#12313f]/70 px-4 py-3">
              <div className="flex-1">
                <div className="mb-1 flex justify-between text-[0.85rem] text-[rgba(236,247,246,0.8)]">
                  <span>Progresso</span>
                  <span>{senhasTentadas} / {totalSenhas} ({Math.round((senhasTentadas / totalSenhas) * 100)}%)</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#0a1922]">
                  <div
                    className="h-full rounded-full bg-[linear-gradient(90deg,#f5ca7a,#20c7a3)] transition-[width] duration-150"
                    style={{ width: `${(senhasTentadas / totalSenhas) * 100}%` }}
                  />
                </div>
                <p className="mt-1 text-[0.78rem] text-[rgba(236,247,246,0.6)]">
                  {totalSenhas - senhasTentadas} senhas restantes
                </p>
              </div>
            </div>
          )}

          <textarea
            className="min-h-[300px] w-full resize-y rounded-[18px] border border-white/10 bg-[#07131a] p-[18px] text-[0.95rem] leading-[1.55] text-[#d9efef] outline-none placeholder:text-[rgba(217,239,239,0.42)] [font-family:'Cascadia_Code','Consolas',monospace]"
            readOnly
            value={result}
            placeholder="Nenhuma resposta ainda."
          />
        </section>
      </section>
    </main>
  );
}

export default App;
