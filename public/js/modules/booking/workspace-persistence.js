// Commit the currently open autocomplete editor before collecting pending patches.
function workspaceFinishEditing() {
    const editor=hotGridInstance?.getActiveEditor?.();
    if(!editor?.isOpened?.())return Promise.resolve(true);
    return new Promise(resolve=>editor.finishEditing(false,false,valid=>resolve(valid!==false)));
}
