import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposer } from './ChatComposer';

describe('ChatComposer (Liquid Glass)', () => {
  const createObjectUrlMock = vi.fn(() => 'blob:mock-preview-1');
  const revokeObjectUrlMock = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    createObjectUrlMock.mockClear().mockImplementation(() => 'blob:mock-preview-1');
    revokeObjectUrlMock.mockClear();
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = revokeObjectUrlMock;
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  });

  it('attaches PNG via Ctrl+V paste, allows removing preview with URL.revokeObjectURL and supports captionless send', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(true);

    const { container, unmount } = render(
      <ChatComposer
        placeholder="Mensagem em #geral"
        inputAriaLabel="Enviar mensagem em #geral"
        onSubmit={onSubmit}
      />,
    );

    const input = screen.getByLabelText('Enviar mensagem em #geral');
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'print.png', {
      type: 'image/png',
    });

    fireEvent.paste(input, {
      clipboardData: {
        items: [
          {
            kind: 'file',
            type: 'image/png',
            getAsFile: () => pngFile,
          },
        ],
        files: [pngFile],
      },
    });

    expect(createObjectUrlMock).toHaveBeenCalledWith(pngFile);
    expect(screen.getByAltText('Prévia de print.png')).toBeInTheDocument();
    expect(container.querySelector('form.voxa-chat-composer')).toHaveClass(
      'voxa-chat-composer--has-preview',
    );

    const sendBtn = screen.getByRole('button', { name: /^enviar$/i });
    expect(sendBtn).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /remover anexo/i }));
    expect(revokeObjectUrlMock).toHaveBeenCalledWith('blob:mock-preview-1');
    expect(screen.queryByAltText('Prévia de print.png')).not.toBeInTheDocument();

    // Attach GIF up to 8 MB (6 MB should pass) and send without text
    const gifBytes = new Uint8Array([71, 73, 70, 56]);
    const bigGif = new File([gifBytes], 'animado.gif', { type: 'image/gif' });
    Object.defineProperty(bigGif, 'size', { value: 6 * 1024 * 1024 });

    fireEvent.paste(input, {
      clipboardData: {
        items: [
          {
            kind: 'file',
            type: 'image/gif',
            getAsFile: () => bigGif,
          },
        ],
        files: [bigGif],
      },
    });

    expect(screen.getByText('GIF')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        content: '',
        file: expect.objectContaining({
          file: bigGif,
          kind: 'GIF',
        }),
      }),
    );

    unmount();
    expect(revokeObjectUrlMock).toHaveBeenCalled();
  });

  it('rejects empty files, >5MB images, >8MB GIFs and unsupported MIME types', () => {
    const onValidationError = vi.fn();
    render(
      <ChatComposer
        placeholder="Mensagem"
        inputAriaLabel="Enviar mensagem"
        onValidationError={onValidationError}
        onSubmit={vi.fn()}
      />,
    );

    const fileInput = screen.getByLabelText(
      /selecionar imagem ou gif para enviar/i,
    ) as HTMLInputElement;

    const emptyFile = new File([], 'vazio.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [emptyFile] } });
    expect(onValidationError).toHaveBeenLastCalledWith(
      expect.stringMatching(/vazio/i),
    );

    const hugePng = new File([new Uint8Array([1, 2])], 'grande.png', {
      type: 'image/png',
    });
    Object.defineProperty(hugePng, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugePng] } });
    expect(onValidationError).toHaveBeenLastCalledWith(
      expect.stringMatching(/5 MB/i),
    );

    const hugeGif = new File([new Uint8Array([1, 2])], 'gigante.gif', {
      type: 'image/gif',
    });
    Object.defineProperty(hugeGif, 'size', { value: 9 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugeGif] } });
    expect(onValidationError).toHaveBeenLastCalledWith(
      expect.stringMatching(/8 MB/i),
    );

    const exeSpoof = new File([new Uint8Array([77, 90])], 'malware.exe', {
      type: 'application/x-msdownload',
    });
    fireEvent.change(fileInput, { target: { files: [exeSpoof] } });
    expect(onValidationError).toHaveBeenLastCalledWith(
      expect.stringMatching(/formato não suportado/i),
    );
  });
});
