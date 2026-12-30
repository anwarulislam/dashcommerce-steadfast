export const style = `
.sf-panel {font-size:14px;line-height:1.55;max-width:1200px;margin:auto}
.sf-panel fieldset {border:none;min-width:0;padding:0}
.sf-panel h2 {font-size:23px;font-weight:650;margin-right:auto}
.sf-panel p {margin:9px 0}
.sf-panel .sf-box {padding:18px;margin:14px 0;border:1px solid #879c973f;border-radius:14px;background:var(--color-kumo-base,transparent);overflow-wrap:anywhere}
.sf-panel article {display:grid;grid-template-columns:1fr 1fr;gap:18px}
.sf-panel .sf-actions {display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:8px 0}
.sf-panel input,.sf-panel select,.sf-panel textarea,.sf-panel button {border:1px solid #879c9780;border-radius:8px;padding:8px 11px;background:transparent;color:inherit;max-width:100%}
.sf-panel input[type=number] {width:108px}
.sf-panel input[type=checkbox] {vertical-align:middle;accent-color:#08745d;width:17px;height:17px}
.sf-panel input[type=search] {width:260px}
.sf-panel button,.sf-panel summary {cursor:pointer;font-weight:600}
.sf-panel button:hover,.sf-panel button[aria-pressed=true],.sf-panel .sf-primary {background:#09664f;color:white}
.sf-panel button:disabled {opacity:.5;cursor:default}
.sf-panel [role=status] {white-space:pre-line;position:sticky;top:0;z-index:2}
.sf-panel [role=status]:not(:empty) {background:#f6ebcd;color:#6a420a;padding:12px;border-radius:8px}
.sf-panel details label {display:block;margin:12px 0}
.sf-panel textarea {display:block;width:100%}
@media(max-width:840px){.sf-panel article{grid-template-columns:1fr}}
`;
