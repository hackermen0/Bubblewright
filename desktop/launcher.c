// Runs launcher.py in the Mac app's own process. If the app started Python as another program,
// the Dock and the menu bar would show Python's name and icon.
#include <Python.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdlib.h>

static void check(PyStatus status) {
    if (PyStatus_Exception(status)) Py_ExitStatusException(status);
}

int main(int argc, char **argv) {
    char started[PATH_MAX], program[PATH_MAX], home[PATH_MAX + 32], script[PATH_MAX + 32];
    uint32_t size = sizeof started;
    if (_NSGetExecutablePath(started, &size) || !realpath(started, program)) return 1;
    // Contents/MacOS/Bubblewright and Contents/Resources
    for (int up = 0; up < 2; up++) *strrchr(program, '/') = 0;
    snprintf(home, sizeof home, "%s/Resources/python", program);
    snprintf(script, sizeof script, "%s/Resources/launcher.py", program);

    // Isolated: other Pythons and their settings on this Mac don't matter.
    PyConfig config;
    PyConfig_InitIsolatedConfig(&config);
    config.write_bytecode = 0;
    check(PyConfig_SetBytesString(&config, &config.home, home));
    check(PyConfig_SetBytesString(&config, &config.run_filename, script));
    check(PyConfig_SetBytesArgv(&config, argc, argv));
    check(Py_InitializeFromConfig(&config));
    PyConfig_Clear(&config);
    return Py_RunMain();
}
