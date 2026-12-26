# MicroPython for the `code` practice tool

These two files run Python inside the sandboxed runner frame. They are copied unchanged from the official npm package:

- Package: `@micropython/micropython-webassembly-pyscript`
- Exact version: `1.29.0-6`
- Licence: MIT (MicroPython, https://github.com/micropython/micropython/blob/master/LICENSE)
- Tarball: `https://registry.npmjs.org/@micropython/micropython-webassembly-pyscript/-/micropython-webassembly-pyscript-1.29.0-6.tgz`
- Tarball sha256: `416fd43c3ff9c60c871e520cda90e725ad866339b5f59668ef79388330454444`

How it was fetched (in a temp folder, nothing else from the package is kept):

    npm pack @micropython/micropython-webassembly-pyscript@1.29.0-6
    tar xzf micropython-micropython-webassembly-pyscript-1.29.0-6.tgz
    cp package/micropython.mjs package/micropython.wasm app/practice/python/

| File | Path in the package | sha256 |
|---|---|---|
| `micropython.mjs` | `package/micropython.mjs` | `26cc7a99064a16518ab9a695e848efb248bfce504aee56ae73b2af35f3dcbf8b` |
| `micropython.wasm` | `package/micropython.wasm` | `d5913c9327072e71d3e7a2e9384ea326f7d784bcc2f50a01b602c52bd2bdcafd` |

The package has no separate licence file; its `package.json` says `"license": "MIT"`. The other wasm files in the package (ulab and settrace builds) are not used.
