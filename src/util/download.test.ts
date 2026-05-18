import { downloadJson } from './download';

describe('downloadJson', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn().mockReturnValue('blob:mock'),
      writable: true,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it('serializes data as 2-space indented JSON with application/json MIME type', async () => {
    const data = { name: 'Articuno', id: 144 };
    let capturedBlob: Blob | undefined;
    (URL.createObjectURL as ReturnType<typeof vi.fn>).mockImplementationOnce((b: Blob) => {
      capturedBlob = b;
      return 'blob:mock';
    });

    downloadJson(data, 'test.json');

    expect(capturedBlob?.type).toBe('application/json');
    expect(await capturedBlob?.text()).toBe(JSON.stringify(data, null, 2));
  });

  it('clicks the anchor to trigger the download', () => {
    downloadJson({ x: 1 }, 'test.json');
    expect(clickSpy).toHaveBeenCalled();
  });

  it('revokes the object URL after clicking', () => {
    downloadJson({ x: 1 }, 'test.json');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });
});
