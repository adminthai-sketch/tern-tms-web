// Use visual row positions so stripes stay aligned after filtering, sorting and frozen columns.
function workspaceStripeCell(td,visual) {
    td.classList.remove('workspace-row-even','workspace-row-odd');
    td.classList.add(visual%2===0?'workspace-row-even':'workspace-row-odd');
    td.dataset.workspaceRow=String(visual);
}
function workspaceHighlightRow(visual) {
    document.querySelectorAll('#container-grid-container .workspace-row-hover').forEach(cell=>cell.classList.remove('workspace-row-hover'));
    if(visual>=0)document.querySelectorAll('#container-grid-container .tabulator-cell[data-workspace-row="'+visual+'"]').forEach(cell=>cell.classList.add('workspace-row-hover'));
}
