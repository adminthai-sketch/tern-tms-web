// All billing tables use AG Grid Community. Existing columns and billing APIs remain unchanged.
async function billingFinishEditing(grid) {
    const editor = grid?.getActiveEditor?.();
    if (!editor?.isOpened?.()) return true;
    return new Promise(resolve => editor.finishEditing(false, false, valid => resolve(valid !== false)));
}
