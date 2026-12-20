# Your model files

Copy `.gguf` model files into this folder (sub-folders are fine). Open **Settings → System → Models folder**
and press **Use** next to a file: SnokCode AI registers it with the bundled Ollama and loads it into memory.

- Vision projector files (`mmproj-*.gguf`) and the extra parts of a split model are not listed as models.
- The first time a file is used, Ollama imports it, which can take a minute for large files.
