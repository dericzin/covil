// Desinstalador falso para testar "Desinstalar" no Covil sem apagar jogo de verdade.
// Imita o Inno Setup: o .exe aberto se copia para %TEMP%\_iuXXXX.tmp, abre a
// cópia e sai na hora; a cópia espera uns segundos e apaga a pasta do jogo.
//
// Compilar (o compilador vem com o Windows):
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /out:unins000.exe scripts\desinstalador-falso.cs
// Coloque o unins000.exe na pasta de um jogo falso. Com um arquivo "cancelar.txt"
// ao lado, ele sai sem apagar nada (como quem clica "Não" no desinstalador).

using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

class DesinstaladorFalso
{
    static int Main(string[] args)
    {
        const string marca = "/SECONDPHASE=";
        if (args.Length == 0 || !args[0].StartsWith(marca))
        {
            string original = Process.GetCurrentProcess().MainModule.FileName;
            string copia = Path.Combine(Path.GetTempPath(), "_iu" + Guid.NewGuid().ToString("N").Substring(0, 5) + ".tmp");
            File.Copy(original, copia, true);
            var info = new ProcessStartInfo(copia, "\"" + marca + original + "\"") { UseShellExecute = false, WorkingDirectory = Path.GetTempPath() };
            Process.Start(info);
            return 0; // sai na hora, como o Inno
        }

        string exe = args[0].Substring(marca.Length).Trim('"');
        string pasta = Path.GetDirectoryName(exe);
        Thread.Sleep(4000); // "desinstalando..."
        if (File.Exists(Path.Combine(pasta, "cancelar.txt"))) return 1;
        for (int i = 0; i < 10; i++)
        {
            try { Directory.Delete(pasta, true); break; }
            catch (IOException) { Thread.Sleep(500); }
            catch (UnauthorizedAccessException) { Thread.Sleep(500); }
        }
        return 0;
    }
}
