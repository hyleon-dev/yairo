import koffi from 'koffi'

// kernel32 functions for reading a sim's shared memory (iRacing and LMU).

export const FILE_MAP_READ = 0x0004
export const SYNCHRONIZE = 0x00100000
export const WAIT_OBJECT_0 = 0

const kernel32 = koffi.load('kernel32.dll')
export const OpenFileMappingA = kernel32.func('void* __stdcall OpenFileMappingA(uint32 access, bool inherit, str name)')
export const MapViewOfFile = kernel32.func('void* __stdcall MapViewOfFile(void* h, uint32 access, uint32 hi, uint32 lo, size_t n)')
export const UnmapViewOfFile = kernel32.func('bool __stdcall UnmapViewOfFile(void* ptr)')
export const OpenEventA = kernel32.func('void* __stdcall OpenEventA(uint32 access, bool inherit, str name)')
export const WaitForSingleObject = kernel32.func('uint32 __stdcall WaitForSingleObject(void* h, uint32 ms)')
export const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void* h)')
export const RtlMoveMemory = kernel32.func('void __stdcall RtlMoveMemory(_Out_ uint8_t *dst, void *src, size_t n)')
export const RtlMoveMemoryFromAddress = kernel32.func('void __stdcall RtlMoveMemory(_Out_ uint8_t *dst, intptr src, size_t n)')
