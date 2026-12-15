(() => {
  "use strict";
  if (window.__ASSISTENTE_SIAP_PAGE_BRIDGE__) return;
  window.__ASSISTENTE_SIAP_PAGE_BRIDGE__ = true;
  const markReady = () => document.documentElement?.setAttribute("data-assistente-siap-bridge", "0.7.2");
  markReady();
  document.addEventListener("DOMContentLoaded", markReady, { once: true });

  document.addEventListener("assistente-siap:essay-grade", (event) => {
    let request;
    try { request = JSON.parse(String(event.detail || "")); } catch { return; }
    const requestId = String(request?.requestId || "");
    const studentId = String(request?.studentId || "");
    const productionId = String(request?.productionId || "");
    const value = String(request?.value || "");
    const finish = (ok, error = "") => document.dispatchEvent(new CustomEvent("assistente-siap:essay-grade-result", {
      detail: JSON.stringify({ requestId, ok, error })
    }));
    if (location.pathname !== "/NotasModeloEdicao.aspx" || !/^[\w-]{1,80}$/.test(requestId) ||
        !studentId || !/^\d{1,3},\d$/.test(value) || Number(value.replace(",", ".")) > 10 ||
        typeof window.jQuery !== "function") return finish(false, "Não foi possível confirmar a gravação no SIAP.");
    const cells = [...document.querySelectorAll(".listaDeProducaoTexto .itens > .item[data-matricula]")]
      .filter(cell => cell.dataset.matricula === studentId && (!productionId || cell.dataset.prodtexto === productionId));
    const inputs = cells.length === 1 ? [...cells[0].querySelectorAll('input:not([type="hidden"])')] : [];
    if (inputs.length !== 1 || inputs[0].disabled) return finish(false, "Campo de Produção Textual não encontrado.");
    const input = inputs[0];
    const $ = window.jQuery;
    let done = false;
    const cleanup = () => { clearTimeout(timeout); $(document).off("ajaxComplete", onComplete); };
    const complete = (ok, error = "") => { if (done) return; done = true; cleanup(); finish(ok, error); };
    const onComplete = (_event, xhr, settings) => {
      if (!/\/WMAtualizaNotaProducaoTexto(?:\?|$)/.test(settings.url || "")) return;
      let body;
      try { body = JSON.parse(settings.data); } catch { return; }
      if (String(body.matricula) !== studentId || String(body.nota) !== value.replace(",", ".")) return;
      complete(xhr.status === 200 && !xhr.responseJSON?.Message,
        "O SIAP não confirmou a gravação da nota. Confira a grade antes de sair.");
    };
    const timeout = setTimeout(() => complete(false, "O SIAP não respondeu à gravação da nota. Confira a grade antes de sair."), 20000);
    $(document).on("ajaxComplete", onComplete);
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.blur();
  });

  document.addEventListener("assistente-siap:postback", (event) => {
    let request;
    try { request = JSON.parse(String(event.detail || "")); } catch { return; }
    const target = String(request?.target || "");
    const argument = String(request?.argument || "");
    if (!/^ctl00\$(?:ctl00\$)?cphFuncionalidade\$/.test(target)) return;
    if (typeof window.__doPostBack !== "function") return;
    document.documentElement?.setAttribute("data-assistente-siap-last-postback", target);
    document.documentElement?.setAttribute("data-assistente-siap-last-argument", argument);
    if (target.includes("$treeView") && /^cphFuncionalidade_cphCampos_treeViewt\d+$/.test(String(request?.elementId || ""))) {
      const link = document.getElementById(request.elementId);
      const href = link?.getAttribute("href") || "";
      if (link?.closest("#cphFuncionalidade_cphCampos_treeView") && href.includes(`__doPostBack('${target}'`)) {
        link.click();
        return;
      }
    }
    window.__doPostBack(target, argument);
  });
})();
