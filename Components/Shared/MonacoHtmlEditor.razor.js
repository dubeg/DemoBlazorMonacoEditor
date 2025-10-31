const instances = new Map();
let monacoModulePromise;

async function loadMonaco() {
    if (!monacoModulePromise) {
        monacoModulePromise = import('/lib/monaco-editor/monaco.js');
    }

    return monacoModulePromise;
}

async function getMonaco() {
    const module = await loadMonaco();
    return module?.default ?? module;
}

function ensureShadowContainer(hostElement) {
    if (!hostElement) {
        throw new Error('A host element is required for MonacoHtmlEditor.');
    }

    if (hostElement._monacoShadowRoot && hostElement._monacoShadowContainer) {
        return {
            shadowRoot: hostElement._monacoShadowRoot,
            container: hostElement._monacoShadowContainer
        };
    }

    if (typeof hostElement.attachShadow !== 'function') {
        console.warn('Shadow DOM is not supported in this browser. Falling back to light DOM rendering.');
        let fallback = hostElement.querySelector(':scope > .monaco-editor-host');
        if (!fallback) {
            fallback = document.createElement('div');
            fallback.className = 'monaco-editor-host';
            fallback.style.width = '100%';
            fallback.style.height = '100%';
            hostElement.appendChild(fallback);
        }
        return { shadowRoot: null, container: fallback };
    }

    const shadowRoot = hostElement.attachShadow({ mode: 'open' });

    const resetStyle = document.createElement('style');
    resetStyle.textContent = `
        :host {
            all: initial;
            display: block;
            width: 100%;
            height: 100%;
        }
        .monaco-editor-host {
            all: initial;
            position: relative;
            display: block;
            width: 100%;
            height: 100%;
        }
    `;

    const monacoLink = document.createElement('link');
    monacoLink.rel = 'stylesheet';
    monacoLink.href = '/lib/monaco-editor/monaco.css';

    const container = document.createElement('div');
    container.className = 'monaco-editor-host';

    shadowRoot.append(monacoLink, resetStyle, container);

    hostElement._monacoShadowRoot = shadowRoot;
    hostElement._monacoShadowContainer = container;

    return { shadowRoot, container };
}

function scheduleValueDispatch(editorId, dotNetRef) {
    const instance = instances.get(editorId);
    if (!instance || !dotNetRef) {
        return;
    }

    if (instance.debounceHandle) {
        clearTimeout(instance.debounceHandle);
    }

    instance.debounceHandle = setTimeout(() => {
        try {
            dotNetRef.invokeMethodAsync('HandleEditorValueChanged', instance.editor.getValue());
        } catch (error) {
            console.debug('Monaco editor change dispatch failed', error);
        }
    }, 150);
}

export async function initialize(editorId, element, options, dotNetRef, initialValue) {
    if (!editorId) {
        throw new Error('editorId is required to initialize MonacoHtmlEditor.');
    }

    if (!element) {
        throw new Error('Element reference is required to initialize MonacoHtmlEditor.');
    }

    const { container, shadowRoot } = ensureShadowContainer(element);
    const monaco = await getMonaco();

    const editorOptions = {
        value: typeof initialValue === 'string' ? initialValue : '',
        language: options?.language ?? 'html',
        theme: options?.theme ?? 'vs',
        readOnly: !!options?.readOnly,
        automaticLayout: options?.automaticLayout !== false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        wordWrap: options?.wordWrap ? 'on' : 'off',
        renderWhitespace: 'boundary',
        renderLineHighlight: 'line'
    };

    const editor = monaco.editor.create(container, editorOptions);
    const subscription = editor.onDidChangeModelContent(() => scheduleValueDispatch(editorId, dotNetRef));
    const resizeObserver = new ResizeObserver(() => editor.layout());
    resizeObserver.observe(element);

    instances.set(editorId, {
        editor,
        subscription,
        resizeObserver,
        dotNetRef,
        debounceHandle: null,
        monaco,
        hostElement: element,
        shadowRoot,
        container,
        completionProvider: null
    });

    // Register completion provider for @Model IntelliSense
    if (options?.modelProperties && Array.isArray(options.modelProperties)) {
        registerModelCompletionProvider(editorId, options.modelProperties);
    }
}

export function setValue(editorId, value) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    const editor = instance.editor;
    const nextValue = typeof value === 'string' ? value : '';

    if (editor.getValue() === nextValue) {
        return;
    }

    const model = editor.getModel();
    if (!model) {
        return;
    }

    const fullRange = model.getFullModelRange();
    const editorSelection = editor.getSelection();

    editor.pushUndoStop();
    editor.executeEdits('external-update', [{ range: fullRange, text: nextValue }]);
    editor.pushUndoStop();

    if (editorSelection) {
        editor.setSelection(editorSelection);
    }
}

export async function setLanguage(editorId, language) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    const editor = instance.editor;
    const monaco = instance.monaco ?? await getMonaco();
    const model = editor.getModel();
    if (!model) {
        return;
    }

    const languageId = typeof language === 'string' && language.trim().length > 0 ? language : 'html';
    monaco.editor.setModelLanguage(model, languageId);
}

export async function setTheme(editorId, theme) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    const monaco = instance.monaco ?? await getMonaco();
    const themeName = typeof theme === 'string' && theme.trim().length > 0 ? theme : 'vs';
    monaco.editor.setTheme(themeName);
}

export function setReadOnly(editorId, readOnly) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    instance.editor.updateOptions({ readOnly: !!readOnly });
}

export function setWordWrap(editorId, wordWrap) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    instance.editor.updateOptions({ wordWrap: wordWrap ? 'on' : 'off' });
}

export function setModelProperties(editorId, modelProperties) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    // Dispose old completion provider if exists
    if (instance.completionProvider) {
        instance.completionProvider.dispose();
        instance.completionProvider = null;
    }

    // Register new completion provider
    if (modelProperties && Array.isArray(modelProperties)) {
        registerModelCompletionProvider(editorId, modelProperties);
    }
}

function registerModelCompletionProvider(editorId, modelProperties) {
    const instance = instances.get(editorId);
    if (!instance || !instance.monaco) {
        return;
    }

    const monaco = instance.monaco;
    const editor = instance.editor;
    const model = editor.getModel();
    if (!model) {
        return;
    }

    const languageId = model.getLanguageId();

    // Register completion provider
    const completionProvider = monaco.languages.registerCompletionItemProvider(languageId, {
        triggerCharacters: ['.'],
        provideCompletionItems: (model, position) => {
            const textUntilPosition = model.getValueInRange({
                startLineNumber: position.lineNumber,
                startColumn: 1,
                endLineNumber: position.lineNumber,
                endColumn: position.column
            });

            // Check if we're typing after @Model.
            const match = textUntilPosition.match(/@Model\.(\w*)$/);
            if (!match) {
                return { suggestions: [] };
            }

            const word = model.getWordUntilPosition(position);
            const range = {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: word.startColumn,
                endColumn: word.endColumn
            };

            const suggestions = modelProperties.map(prop => ({
                label: prop.name,
                kind: monaco.languages.CompletionItemKind.Property,
                documentation: prop.documentation || `${prop.type} ${prop.name}`,
                detail: prop.type,
                insertText: prop.name,
                range: range
            }));

            return { suggestions };
        }
    });

    instance.completionProvider = completionProvider;
}

export function dispose(editorId) {
    const instance = instances.get(editorId);
    if (!instance) {
        return;
    }

    const { editor, subscription, resizeObserver, debounceHandle, hostElement, completionProvider } = instance;

    if (debounceHandle) {
        clearTimeout(debounceHandle);
    }

    subscription?.dispose?.();
    resizeObserver?.disconnect?.();
    completionProvider?.dispose?.();
    editor?.dispose?.();

    if (hostElement?._monacoShadowRoot && hostElement?._monacoShadowContainer) {
        hostElement._monacoShadowRoot.textContent = '';
        delete hostElement._monacoShadowRoot;
        delete hostElement._monacoShadowContainer;
    }

    instances.delete(editorId);
}

