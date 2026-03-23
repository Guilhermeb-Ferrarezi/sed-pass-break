type RequestState = "idle" | "loading" | "success" | "error";


const base = "@max20";
const resultadoReal = "sucess";
const chars = "abcdefghijklmnopqrstuvwxyz0123456789_";
const caracteres = Array.from(chars);
const maxExtras = 4;

const ok: RequestState = "idle";

export default async function descobrirSenha(
  base: string,
  caracteres: string[],
  resultadoReal: number | string,
  maxExtras: number,
): Promise<string | null> {
  function gerarResultado(valor: string): string {
    return valor;
  }
  if (ok) {
    if (gerarResultado(base) === resultadoReal) {
      return base;
    }

    function tentar(atual: string, profundidade: number): string | null {
      if (gerarResultado(atual) === resultadoReal) {
        return atual;
      }

      if (profundidade === maxExtras) {
        return null;
      }

      for (const char of caracteres) {
        const resultado = tentar(atual + char, profundidade + 1);
        console.log(`Tentando: ${atual + char}`);
        if (resultado !== null) {
          return resultado;
        }
      }

      return null;
    }
    return tentar(base, 0);
  } else {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return null;
  }
}

const resultado = await descobrirSenha(base, caracteres, resultadoReal, maxExtras);

console.log(resultado);
  