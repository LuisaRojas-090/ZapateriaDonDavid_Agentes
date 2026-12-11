/**
 * Casos de uso de clientes (agente 05). DUENO, GERENTE y VENDEDOR.
 *
 *   GET  /api/clientes      búsqueda por nombre o teléfono + resumen de apartados vigentes y saldo
 *   GET  /api/clientes/:id  cliente con sus apartados, abonos y saldo pendiente
 *   POST /api/clientes      alta (201)
 *   PUT  /api/clientes/:id  edición
 *
 * El directorio de clientes es común a todas las tiendas; los apartados y saldos se
 * calculan con la sucursal activa (para el Dueño en vista consolidada, todas).
 */
import {
  asegurarPermiso,
  asegurarValido,
  validarCliente,
  type Cliente,
} from '../../../dominio/index.js';
import type { CambiosCliente, ClienteConApartados, ClienteConResumen, Paginacion } from '../../puertos/index.js';
import {
  existeOFalla,
  paginado,
  texto,
  textoOpcional,
  type Actor,
  type ContextoOperacion,
  type DependenciasCatalogos,
  type ListadoPaginado,
} from './dependencias.js';
import { clienteConApartadosADto, clienteConResumenADto } from './dtos.js';

export interface ConsultaClientes {
  busqueda?: string;
}

function leerDatosCliente(entrada: unknown): CambiosCliente {
  asegurarValido(validarCliente(entrada));
  const datos = entrada as Record<string, unknown>;
  return {
    nombre_completo: texto(datos['nombre_completo']),
    telefono: texto(datos['telefono']).replace(/\D/g, ''),
    observaciones: textoOpcional(datos['observaciones']),
  };
}

export class GestionClientes {
  constructor(private readonly deps: DependenciasCatalogos) {}

  async listar(
    { actor, sucursalActiva }: ContextoOperacion,
    consulta: ConsultaClientes,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<ClienteConResumen>> {
    asegurarPermiso(actor, 'clientes.gestionar');
    const busqueda = consulta.busqueda?.trim();
    const resultado = await this.deps.catalogos.listarClientes(
      { alcance: sucursalActiva, ...(busqueda ? { busqueda } : {}) },
      paginacion,
    );
    return paginado(resultado, paginacion, clienteConResumenADto);
  }

  async obtener({ actor, sucursalActiva }: ContextoOperacion, clienteId: string): Promise<ClienteConApartados> {
    asegurarPermiso(actor, 'clientes.gestionar');
    const cliente = existeOFalla(
      await this.deps.catalogos.buscarClienteConApartados(clienteId, sucursalActiva),
      'El cliente no existe.',
    );
    return clienteConApartadosADto(cliente);
  }

  async crear(actor: Actor, entrada: unknown): Promise<Cliente> {
    asegurarPermiso(actor, 'clientes.gestionar');
    const datos = leerDatosCliente(entrada);
    const { uuid, reloj, transacciones, catalogos } = this.deps;
    const cliente: Cliente = { id: uuid.generar(), ...datos, creado_en: reloj.ahora() };
    return transacciones.ejecutar((contexto) => catalogos.crearCliente(contexto, cliente));
  }

  async actualizar(actor: Actor, clienteId: string, entrada: unknown): Promise<Cliente> {
    asegurarPermiso(actor, 'clientes.gestionar');
    const { catalogos, transacciones } = this.deps;
    existeOFalla(await catalogos.buscarClientePorId(clienteId), 'El cliente no existe.');
    const cambios = leerDatosCliente(entrada);
    return transacciones.ejecutar((contexto) => catalogos.actualizarCliente(contexto, clienteId, cambios));
  }
}
